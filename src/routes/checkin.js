const express = require('express');
const path = require('path');

const base = '/api/checkin/events';
const counts = "(SELECT COUNT(DISTINCT student_id) FROM checkin_participants WHERE event_id=e.id)";
const fields = "e.id,e.name,e.location,DATE_FORMAT(e.event_at,'%Y-%m-%dT%H:%i') event_at,e.capacity,e.status";
const fail = (res,status,message) => res.status(status).json({error:message});

module.exports = function checkinRoutes({db,auth,asyncRoute,ExcelJS}) {
  const router = express.Router();
  const guard = (manage, page=false) => asyncRoute(async(req,res,next)=>{
    res.set('Cache-Control','no-store');
    const user = req.session.user;
    if (!user) return res.redirect('/');
    const [roles] = await db.execute(`SELECT u.role primary_role,r.role FROM users u
      LEFT JOIN user_roles r ON r.user_id=u.id WHERE u.id=? AND u.is_active=1`,[user.id]);
    const admin = roles.some(r=>r.primary_role==='admin'||r.role==='admin');
    const creator = roles.some(r=>r.role==='checkin-admin');
    req.attendance = {admin,creator,userId:user.id};
    if (roles.length && (!manage || admin || creator)) {
      if (manage && req.params.id && !admin) {
        const [[owned]] = await db.execute('SELECT id FROM checkin_events WHERE id=? AND created_by=?',[req.params.id,user.id]);
        if (!owned) return fail(res,403,'You can only manage your own events. / Bạn chỉ được quản lý sự kiện của mình.');
      }
      return next();
    }
    if (page) return res.redirect('/');
    return fail(res,403,'Access denied. / Không có quyền truy cập.');
  });
  router.get('/check-in',(_req,res)=>res.redirect('/checkin'));
  for (const url of ['/checkin','/event-checkin']) {
    router.get(url,guard(url==='/event-checkin',true),(_req,res)=>
      res.sendFile(path.resolve(__dirname,'../../public/index.html')));
  }
  router.get('/vendor/jsqr.js',(_req,res)=>res.sendFile(require.resolve('jsqr')));
  router.use(base,auth);
  for (const manage of [true,false]) {
    router.get(base+(manage?'':'/active'),guard(manage),asyncRoute(async(req,res)=>{
      const {admin,creator,userId} = req.attendance;
      const filters = manage ? [] : ["e.status='active'"];
      const params = [];
      if (!admin) {
        const scope = [];
        if (creator) {
          scope.push('e.created_by=?');
          params.push(userId);
        }
        if (!manage) {
          scope.push('EXISTS (SELECT 1 FROM checkin_operators o WHERE o.event_id=e.id AND o.user_id=?)');
          params.push(userId);
        }
        filters.push('('+scope.join(' OR ')+')');
      }
      const where = filters.length ? 'WHERE '+filters.join(' AND ') : '';
      const [rows] = await db.execute(`SELECT ${fields},${counts} student_count ${manage?',e.notes':''}
        FROM checkin_events e ${where} ORDER BY e.event_at DESC,e.id DESC`,params);
      res.json(rows);
    }));
  }

  router.get([base+'/operators',base+'/:id/operators'],guard(true),asyncRoute(async(req,res)=>{
    const [rows] = await db.execute(`SELECT u.id,u.name,u.email,o.user_id IS NOT NULL AS assigned
      FROM users u LEFT JOIN checkin_operators o ON o.user_id=u.id AND o.event_id=?
      WHERE u.is_active=1 ORDER BY assigned DESC,u.name,u.id`,[req.params.id||null]);
    res.json(rows);
  }));

  const save = asyncRoute(async(req,res)=>{
    const {name,location,event_at,capacity,notes,status='active'} = req.body || {};
    const limit = capacity==null || capacity==='' ? null : Number(capacity);
    const date = new Date(event_at+'Z');
    if (typeof event_at!=='string' || (capacity!=null && !['string','number'].includes(typeof capacity)) ||
        typeof name!=='string' || !name.trim() || name.length>255 ||
        (location!=null && (typeof location!=='string'||location.length>255)) ||
        (notes!=null && (typeof notes!=='string'||notes.length>10000)) ||
        !/^[1-9]\d{3}-\d\d-\d\dT\d\d:\d\d$/.test(event_at) ||
        !Number.isFinite(date.getTime()) || date.toISOString().slice(0,16)!==event_at ||
        (limit!==null && (!/^\d+$/.test(capacity)||limit<1||limit>4294967295)) ||
        !['active','stopped'].includes(status))
      return fail(res,400,'Invalid event details. / Thông tin sự kiện không hợp lệ.');
    const values = [name.trim(),location?.trim()||null,event_at.replace('T',' '),limit,notes?.trim()||null,status];
    const operators = req.body.operator_ids;
    const invalid = () => fail(res,400,'Select active accounts only. / Chỉ chọn tài khoản đang hoạt động.');
    if (operators!==undefined && (!Array.isArray(operators) ||
        operators.some(id=>!Number.isSafeInteger(id)||id<1))) return invalid();
    const conn = await db.getConnection();
    let id = Number(req.params.id);
    try {
      await conn.beginTransaction();
      if (id) {
        const [result] = await conn.execute('UPDATE checkin_events SET name=?,location=?,event_at=?,capacity=?,notes=?,status=? WHERE id=?',
          [...values,id]);
        if (!result.affectedRows) {
          await conn.rollback();
          return fail(res,404,'Event not found. / Không tìm thấy sự kiện.');
        }
      } else {
        const [result] = await conn.execute('INSERT INTO checkin_events(name,location,event_at,capacity,notes,status,created_by) VALUES(?,?,?,?,?,?,?)',
          [...values,req.session.user.id]);
        id = result.insertId;
      }
      if (operators!==undefined) {
        await conn.execute('DELETE FROM checkin_operators WHERE event_id=?',[id]);
        const ids = [...new Set(operators)];
        if (ids.length) {
          const [result] = await conn.query(`INSERT INTO checkin_operators(event_id,user_id)
            SELECT ?,id FROM users WHERE is_active=1 AND id IN (?)`,[id,ids]);
          if (result.affectedRows!==ids.length) {
            await conn.rollback();
            return invalid();
          }
        }
      }
      await conn.commit();
      res.status(req.params.id?200:201).json({id});
    } catch(error) {
      await conn.rollback();
      throw error;
    } finally { conn.release(); }
  });
  router.param('id',(req,res,next,id)=>/^[1-9]\d{0,9}$/.test(id)?next():fail(res,400,'Invalid ID. / ID không hợp lệ.'));
  router.post(base,guard(true),save);
  router.put(base+'/:id',guard(true),save);

  router.delete(base+'/:id',guard(true),asyncRoute(async(req,res)=>{
    const conn = await db.getConnection();
    const params = [req.params.id];
    try {
      await conn.beginTransaction();
      const [[event]] = await conn.execute('SELECT id FROM checkin_events WHERE id=? FOR UPDATE',params);
      if (!event) {
        await conn.rollback();
        return fail(res,404,'Event not found. / Không tìm thấy sự kiện.');
      }
      await conn.execute('DELETE FROM checkin_participants WHERE event_id=?',params);
      await conn.execute('DELETE FROM checkin_events WHERE id=?',params);
      await conn.commit();
      res.json({ok:true});
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally { conn.release(); }
  }));

  // Serialize records against event status updates.
  for (const commit of [false,true]) {
    router.post(base+'/:id/'+(commit?'record':'preview'),guard(false),asyncRoute(async(req,res)=>{
      const {student_id,method} = req.body || {};
      const id = req.params.id;
      if (typeof student_id!=='string'||!/^20\d{6,7}$/.test(student_id)||!['manual','qr'].includes(method))
        return fail(res,400,'Invalid student ID or method. / Mã số sinh viên hoặc hình thức không hợp lệ.');
      const conn = await db.getConnection();
      try {
        await conn.beginTransaction();
        const [[event]] = await conn.execute('SELECT status,capacity,created_by FROM checkin_events WHERE id=? FOR UPDATE',[id]);
        if (!event || event.status!=='active') {
          await conn.rollback();
          return fail(res,409,'Event unavailable. / Sự kiện không hoạt động.');
        }
        const {admin,creator,userId} = req.attendance;
        if (!admin && !(creator && event.created_by===userId)) {
          const [[assigned]] = await conn.execute(
            'SELECT user_id FROM checkin_operators WHERE event_id=? AND user_id=?',[id,userId]);
          if (!assigned) {
            await conn.rollback();
            return fail(res,403,'You are not assigned to this event. / Bạn chưa được phân công điểm danh cho sự kiện này.');
          }
        }
        const [[prior]] = await conn.execute(
          'SELECT id FROM checkin_participants WHERE event_id=? AND student_id=? LIMIT 1',[id,student_id]);
        if (commit) {
          await conn.execute(`INSERT INTO checkin_participants(event_id,student_id,method,recorded_at,checked_in_by)
            VALUES(?,?,?,UTC_TIMESTAMP()+INTERVAL 7 HOUR,?)`,[id,student_id,method,req.session.user.id]);
        }
        const [[row]] = await conn.execute(`SELECT ${counts} total FROM checkin_events e WHERE id=?`,[id]);
        const full = event.capacity!==null && Number(row.total)>=event.capacity;
        const result = {repeat:Boolean(prior),full,student_count:Number(row.total)};
        await conn.commit();
        res.json(result);
      } catch (error) {
        await conn.rollback();
        throw error;
      } finally { conn.release(); }
    }));
  }

  router.get(base+'/:id/history',guard(true),asyncRoute(async(req,res)=>{
    const [rows] = await db.execute(`SELECT p.id,p.student_id,DATE_FORMAT(p.recorded_at,'%d/%m/%Y %H:%i:%s') recorded_at,
      p.method,u.name AS operator_name,u.email AS operator_email
      FROM checkin_participants p LEFT JOIN users u ON u.id=p.checked_in_by
      WHERE p.event_id=? ORDER BY p.id DESC`,[req.params.id]);
    if (req.query.format!=='xlsx') return res.json(rows);
    const vi = req.query.lang!=='en';
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet(vi?'Điểm danh':'Attendance');
    sheet.addRow(vi?['ID','Mã số sinh viên','Ngày giờ (UTC+7)','Hình thức','Người điểm danh','Email tài khoản']:
      ['ID','Student ID','Time (UTC+7)','Method','Recorded by','Account email']);
    sheet.getRow(1).font={bold:true};
    sheet.views=[{state:'frozen',ySplit:1}];
    [12,22,26,22,32,42].forEach((width,i)=>sheet.getColumn(i+1).width=width);
    for (const row of rows) sheet.addRow([row.id,row.student_id,row.recorded_at,
      row.method==='qr'?(vi?'Quét QR':'QR scan'):(vi?'Nhập thủ công':'Manual'),
      row.operator_name || (vi?'Không có thông tin':'Unavailable'),row.operator_email || '']);
    res.attachment('attendance-'+req.params.id+'.xlsx').send(await book.xlsx.writeBuffer());
  }));
  return router;
};
