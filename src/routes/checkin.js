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
    if (roles.some(r=>r.primary_role==='admin' || r.role==='admin' || r.role==='checkin-admin' ||
      (!manage && r.role==='checkin-operator'))) return next();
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
    router.get(base+(manage?'':'/active'),guard(manage),asyncRoute(async(_req,res)=>{
      const [rows] = await db.execute(`SELECT ${fields},${counts} student_count ${manage?',e.notes':''}
        FROM checkin_events e ${manage?'':"WHERE e.status='active'"} ORDER BY event_at DESC,e.id DESC`);
      res.json(rows);
    }));
  }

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
    if (req.params.id) {
      const [result] = await db.execute('UPDATE checkin_events SET name=?,location=?,event_at=?,capacity=?,notes=?,status=? WHERE id=?',
        [...values,req.params.id]);
      if (!result.affectedRows) return fail(res,404,'Event not found. / Không tìm thấy sự kiện.');
      return res.json({id:Number(req.params.id)});
    }
    const [result] = await db.execute('INSERT INTO checkin_events(name,location,event_at,capacity,notes,status,created_by) VALUES(?,?,?,?,?,?,?)',
      [...values,req.session.user.id]);
    res.status(201).json({id:result.insertId});
  });
  router.param('id',(req,res,next,id)=>/^[1-9]\d{0,9}$/.test(id)?next():fail(res,400,'Invalid ID. / ID không hợp lệ.'));
  router.post(base,guard(true),save);
  router.put(base+'/:id',guard(true),save);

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
        const [[event]] = await conn.execute('SELECT status,capacity FROM checkin_events WHERE id=? FOR UPDATE',[id]);
        if (!event || event.status!=='active') {
          await conn.rollback();
          return fail(res,409,'Event unavailable. / Sự kiện không hoạt động.');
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
    const [rows] = await db.execute(`SELECT id,student_id,DATE_FORMAT(recorded_at,'%d/%m/%Y %H:%i:%s') recorded_at,
      method FROM checkin_participants WHERE event_id=? ORDER BY id DESC`,[req.params.id]);
    if (req.query.format!=='xlsx') return res.json(rows);
    const vi = req.query.lang!=='en';
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet(vi?'Điểm danh':'Attendance');
    sheet.addRow(vi?['ID','Mã số sinh viên','Ngày giờ (UTC+7)','Hình thức']:
      ['ID','Student ID','Time (UTC+7)','Method']);
    sheet.getRow(1).font={bold:true};
    sheet.views=[{state:'frozen',ySplit:1}];
    [12,22,26,22].forEach((width,i)=>sheet.getColumn(i+1).width=width);
    for (const row of rows) sheet.addRow([row.id,row.student_id,row.recorded_at,
      row.method==='qr'?(vi?'Quét QR':'QR scan'):(vi?'Nhập thủ công':'Manual')]);
    res.attachment('attendance-'+req.params.id+'.xlsx').send(await book.xlsx.writeBuffer());
  }));
  return router;
};
