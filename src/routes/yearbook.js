const express = require('express');

function createYearbookRoutes(context) {
  const { db, auth, yearbookAdmin: admin, asyncRoute, one, yearbookUpload, yearbookRoot, path, fs, crypto } = context;
  const router = express.Router();
  const leadershipRoles = new Set(['secretary','deputy_secretary','committee_member','student_association_president']);
  const roles = new Set([...leadershipRoles,'group_member','group_chair','group_deputy_chair','group_committee_member']);
  const organizations = new Set(['youth_union','student_association']);
  const imageExtensions = new Set(['.jpg','.jpeg','.png','.webp']);
  const audit = (conn,user,action,targetType,targetId,beforeData,afterData) => conn.execute(
    'INSERT INTO yearbook_audit_log(user_id,user_email,action,target_type,target_id,before_data,after_data) VALUES(?,?,?,?,?,?,?)',
    [user.id,user.email,action,targetType,targetId,beforeData?JSON.stringify(beforeData):null,afterData?JSON.stringify(afterData):null]
  );
  const termPayload = body => ({start_year:Number(body.start_year),end_year:Number(body.end_year),title:String(body.title||'').trim(),introduction:String(body.introduction||'').trim(),sort_order:Number(body.sort_order)||0,is_published:body.is_published===true||body.is_published==='true'||body.is_published===1});
  const validTerm = value => value.title && Number.isInteger(value.start_year) && Number.isInteger(value.end_year) && value.start_year >= 1956 && value.end_year >= value.start_year && value.end_year <= 65535;
  const schoolYear = body => body.school_year == null || body.school_year === '' ? null : Number(body.school_year);
  const validSchoolYear = year => year === null || (Number.isInteger(year) && year >= 1956 && year < 65535);
  const invalidGroup = res => res.status(400).json({error:'Thông tin ban/nhóm, tổ chức hoặc năm học không hợp lệ.',error_en:'Invalid group, organization, or school year.'});
  const invalidPerson = res => res.status(400).json({error:'Thông tin nhân sự, chức vụ, ban/nhóm hoặc năm học không hợp lệ.',error_en:'Invalid person, title, group, or school year.'});
  const groupPayload = (body, existingOrganization) => ({term_id:Number(body.term_id),school_year:schoolYear(body),name:String(body.name||'').trim(),organization:body.organization === undefined ? existingOrganization ?? inferredOrganization(body.name) : body.organization,sort_order:Number(body.sort_order)||0});
  const inferredOrganization = name => /hoi sinh vien|student association/i.test(String(name ?? '').normalize('NFD').replace(/\p{M}/gu,''))
    ? 'student_association' : 'youth_union';
  const personPayload = (body, existingRole = null) => ({term_id:Number(body.term_id),group_id:body.group_id?Number(body.group_id):null,school_year:schoolYear(body),role:String(body.role||''),secondary_role:body.secondary_role === undefined ? existingRole : body.secondary_role === '' ? null : body.secondary_role,name:String(body.name||'').trim(),academic_title:String(body.academic_title||'').trim(),biography:String(body.biography||'').trim(),sort_order:Number(body.sort_order)||0});
  const validPerson = value => value.name && roles.has(value.role) && Number.isInteger(value.term_id)
    && validSchoolYear(value.school_year)
    && (value.secondary_role === null || (leadershipRoles.has(value.secondary_role) && value.secondary_role !== value.role));
  const validPersonGroup = async (value, conn = db) => {if(value.group_id===null)return !value.role.startsWith('group_');if(!Number.isInteger(value.group_id))return false;const [rows]=await conn.execute('SELECT id FROM yearbook_groups WHERE id=? AND term_id=?',[value.group_id,value.term_id]);return rows.length>0};

  router.get('/api/public/yearbook',asyncRoute(async(_req,res)=>{const [[terms],[groups],[people]]=await Promise.all([db.execute('SELECT id,start_year,end_year,title,introduction,sort_order,cover_stored_name IS NOT NULL has_cover FROM yearbook_terms WHERE is_published=1 ORDER BY sort_order,start_year'),db.execute('SELECT g.id,g.term_id,g.school_year,g.organization,g.name,g.sort_order FROM yearbook_groups g JOIN yearbook_terms t ON t.id=g.term_id WHERE t.is_published=1 ORDER BY g.term_id,g.sort_order,g.id'),db.execute('SELECT p.id,p.term_id,p.group_id,p.school_year,p.role,p.secondary_role,p.name,p.academic_title,p.biography,p.sort_order,p.portrait_stored_name IS NOT NULL has_portrait FROM yearbook_people p JOIN yearbook_terms t ON t.id=p.term_id WHERE t.is_published=1 ORDER BY p.term_id,FIELD(p.role,\'secretary\',\'deputy_secretary\',\'committee_member\',\'student_association_president\',\'group_member\'),p.sort_order,p.id')]);for(const person of people)person.portrait_url=person.has_portrait?`/api/public/yearbook/people/${person.id}/portrait`:null;res.set('Cache-Control','public,max-age=300');res.json({terms:terms.map(term=>({...term,cover_url:term.has_cover?`/api/public/yearbook/terms/${term.id}/cover`:null,people:people.filter(person=>person.term_id===term.id),groups:groups.filter(group=>group.term_id===term.id).map(group=>({...group,people:people.filter(person=>person.group_id===group.id)}))}))})}));
  router.get('/api/public/yearbook/people/:id/portrait',asyncRoute(async(req,res)=>{const [rows]=await db.execute('SELECT p.* FROM yearbook_people p JOIN yearbook_terms t ON t.id=p.term_id WHERE p.id=? AND t.is_published=1',[req.params.id]),person=one(rows);if(!person?.portrait_stored_name)return res.status(404).end();const file=path.join(yearbookRoot,path.basename(person.portrait_stored_name));if(!fs.existsSync(file))return res.status(404).end();res.set('Cache-Control','public,max-age=86400');res.sendFile(file)}));

  router.get('/api/public/yearbook/terms/:id/cover',asyncRoute(async(req,res)=>{
    const [rows]=await db.execute('SELECT cover_stored_name FROM yearbook_terms WHERE id=? AND is_published=1',[req.params.id]);
    const storedName=one(rows)?.cover_stored_name;
    if(!storedName)return res.status(404).end();
    const file=path.join(yearbookRoot,path.basename(storedName));
    if(!fs.existsSync(file))return res.status(404).end();
    res.set('Cache-Control','no-cache');
    res.sendFile(file);
  }));

  router.post('/api/admin/yearbook/terms/:id/cover',auth,admin,yearbookUpload.single('cover'),asyncRoute(async(req,res)=>{
    const extension=path.extname(req.file?.originalname||'').toLowerCase();
    if(!req.file||!imageExtensions.has(extension)||!req.file.mimetype.startsWith('image/')){
      return res.status(400).json({error:'Chọn ảnh JPG, PNG hoặc WebP.',error_en:'Choose a JPG, PNG, or WebP image.'});
    }
    const termId=Number(req.params.id);
    const storedName=`term-cover-${crypto.randomUUID()}${extension}`;
    const file=path.join(yearbookRoot,storedName);
    const conn=await db.getConnection();
    let written=false;
    let previousCover;
    try{
      await conn.beginTransaction();
      const [rows]=await conn.execute('SELECT cover_stored_name FROM yearbook_terms WHERE id=? FOR UPDATE',[termId]);
      const term=one(rows);
      if(!term){
        await conn.rollback();
        return res.status(404).json({error:'Không tìm thấy nhiệm kỳ.',error_en:'Term not found.'});
      }
      previousCover=term.cover_stored_name;
      await fs.promises.writeFile(file,req.file.buffer,{flag:'wx'});
      written=true;
      await conn.execute('UPDATE yearbook_terms SET cover_stored_name=?,updated_by=? WHERE id=?',[storedName,req.session.user.id,termId]);
      await audit(conn,req.session.user,'upload_cover','term',termId,{has_cover:Boolean(previousCover)},{has_cover:true,original_name:req.file.originalname});
      await conn.commit();
    }catch(error){
      await conn.rollback();
      if(written)await fs.promises.unlink(file).catch(()=>{});
      throw error;
    }finally{
      conn.release();
    }
    if(previousCover)await fs.promises.unlink(path.join(yearbookRoot,path.basename(previousCover))).catch(()=>{});
    res.json({ok:true});
  }));

  router.get('/api/admin/yearbook',auth,admin,asyncRoute(async(_req,res)=>{const [[terms],[groups],[people],[auditRows]]=await Promise.all([db.execute('SELECT id,start_year,end_year,title,introduction,sort_order,is_published,updated_by,created_at,updated_at,cover_stored_name IS NOT NULL has_cover FROM yearbook_terms ORDER BY sort_order,start_year'),db.execute('SELECT * FROM yearbook_groups ORDER BY term_id,sort_order,id'),db.execute('SELECT id,term_id,group_id,school_year,role,secondary_role,name,academic_title,biography,sort_order,portrait_original_name,portrait_stored_name IS NOT NULL has_portrait FROM yearbook_people ORDER BY term_id,role,sort_order,id'),db.execute('SELECT id,user_email,action,target_type,target_id,before_data,after_data,created_at FROM yearbook_audit_log ORDER BY created_at DESC LIMIT 100')]);res.json({terms:terms.map(term=>({...term,people:people.filter(person=>person.term_id===term.id),groups:groups.filter(group=>group.term_id===term.id)})),audit:auditRows})}));

  router.post('/api/admin/yearbook/terms',auth,admin,asyncRoute(async(req,res)=>{const value=termPayload(req.body);if(!validTerm(value))return res.status(400).json({error:'Thông tin nhiệm kỳ không hợp lệ.'});const conn=await db.getConnection();try{await conn.beginTransaction();const [result]=await conn.execute('INSERT INTO yearbook_terms(start_year,end_year,title,introduction,sort_order,is_published,updated_by) VALUES(?,?,?,?,?,?,?)',[value.start_year,value.end_year,value.title,value.introduction||null,value.sort_order,value.is_published,req.session.user.id]);await audit(conn,req.session.user,'create','term',result.insertId,null,value);await conn.commit();res.status(201).json({id:result.insertId})}catch(error){await conn.rollback();throw error}finally{conn.release()}}));
  router.patch('/api/admin/yearbook/terms/:id',auth,admin,asyncRoute(async(req,res)=>{const value=termPayload(req.body),[rows]=await db.execute('SELECT * FROM yearbook_terms WHERE id=?',[req.params.id]),before=one(rows);if(!before)return res.status(404).json({error:'Không tìm thấy nhiệm kỳ.'});if(!validTerm(value))return res.status(400).json({error:'Thông tin nhiệm kỳ không hợp lệ.'});const conn=await db.getConnection();try{await conn.beginTransaction();await conn.execute('UPDATE yearbook_terms SET start_year=?,end_year=?,title=?,introduction=?,sort_order=?,is_published=?,updated_by=? WHERE id=?',[value.start_year,value.end_year,value.title,value.introduction||null,value.sort_order,value.is_published,req.session.user.id,req.params.id]);await audit(conn,req.session.user,'update','term',Number(req.params.id),before,value);await conn.commit();res.json({ok:true})}catch(error){await conn.rollback();throw error}finally{conn.release()}}));

  router.post('/api/admin/yearbook/groups',auth,admin,asyncRoute(async(req,res)=>{const value=groupPayload(req.body);if(!value.name||!organizations.has(value.organization)||!Number.isInteger(value.term_id)||!validSchoolYear(value.school_year))return invalidGroup(res);const [terms]=await db.execute('SELECT id FROM yearbook_terms WHERE id=?',[value.term_id]);if(!terms.length)return res.status(400).json({error:'Nhiệm kỳ không tồn tại.'});const conn=await db.getConnection();try{await conn.beginTransaction();const [result]=await conn.execute('INSERT INTO yearbook_groups(term_id,school_year,organization,name,sort_order) VALUES(?,?,?,?,?)',[value.term_id,value.school_year,value.organization,value.name,value.sort_order]);await audit(conn,req.session.user,'create','group',result.insertId,null,value);await conn.commit();res.status(201).json({id:result.insertId})}catch(error){await conn.rollback();throw error}finally{conn.release()}}));
  router.patch('/api/admin/yearbook/groups/:id',auth,admin,asyncRoute(async(req,res)=>{
    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();
      const [rows] = await conn.execute('SELECT * FROM yearbook_groups WHERE id=? FOR UPDATE',[req.params.id]);
      const before = one(rows);
      if (!before) {
        await conn.rollback();
        return res.status(404).json({error:'Không tìm thấy ban/nhóm.',error_en:'Group not found.'});
      }
      const value = groupPayload(req.body,before.organization);
      if (!value.name || !organizations.has(value.organization) || value.term_id !== before.term_id || !validSchoolYear(value.school_year)) {
        await conn.rollback();
        return invalidGroup(res);
      }
      await conn.execute('UPDATE yearbook_groups SET name=?,sort_order=?,school_year=?,organization=? WHERE id=?',
        [value.name,value.sort_order,value.school_year,value.organization,req.params.id]);
      await audit(conn,req.session.user,'update','group',Number(req.params.id),before,value);
      await conn.commit();
      res.json({ok:true});
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
  }));
  router.delete('/api/admin/yearbook/groups/:id',auth,admin,asyncRoute(async(req,res)=>{const [[groups],[members]]=await Promise.all([db.execute('SELECT * FROM yearbook_groups WHERE id=?',[req.params.id]),db.execute('SELECT id FROM yearbook_people WHERE group_id=? LIMIT 1',[req.params.id])]),before=one(groups);if(!before)return res.status(404).json({error:'Không tìm thấy ban/nhóm.'});if(members.length)return res.status(409).json({error:'Hãy xóa hoặc chuyển toàn bộ thành viên trước khi xóa ban/nhóm.'});const conn=await db.getConnection();try{await conn.beginTransaction();await conn.execute('DELETE FROM yearbook_groups WHERE id=?',[req.params.id]);await audit(conn,req.session.user,'delete','group',Number(req.params.id),before,null);await conn.commit();res.json({ok:true})}catch(error){await conn.rollback();throw error}finally{conn.release()}}));

  router.post('/api/admin/yearbook/people',auth,admin,asyncRoute(async(req,res)=>{const value=personPayload(req.body);if(!validPerson(value)||!await validPersonGroup(value))return invalidPerson(res);const [terms]=await db.execute('SELECT id FROM yearbook_terms WHERE id=?',[value.term_id]);if(!terms.length)return res.status(400).json({error:'Nhiệm kỳ không tồn tại.'});const conn=await db.getConnection();try{await conn.beginTransaction();const [result]=await conn.execute('INSERT INTO yearbook_people(term_id,group_id,school_year,role,secondary_role,name,academic_title,biography,sort_order) VALUES(?,?,?,?,?,?,?,?,?)',[value.term_id,value.group_id,value.school_year,value.role,value.secondary_role,value.name,value.academic_title||null,value.biography||null,value.sort_order]);await audit(conn,req.session.user,'create','person',result.insertId,null,value);await conn.commit();res.status(201).json({id:result.insertId})}catch(error){await conn.rollback();throw error}finally{conn.release()}}));
  router.patch('/api/admin/yearbook/people/:id',auth,admin,asyncRoute(async(req,res)=>{
    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();
      const [rows] = await conn.execute('SELECT * FROM yearbook_people WHERE id=? FOR UPDATE',[req.params.id]);
      const before = one(rows);
      if (!before) {
        await conn.rollback();
        return res.status(404).json({error:'Không tìm thấy nhân sự.',error_en:'Person not found.'});
      }
      const value = personPayload(req.body,before.secondary_role);
      if (!validPerson(value) || !await validPersonGroup(value,conn)) {
        await conn.rollback();
        return invalidPerson(res);
      }
      await conn.execute('UPDATE yearbook_people SET term_id=?,group_id=?,school_year=?,role=?,secondary_role=?,name=?,academic_title=?,biography=?,sort_order=? WHERE id=?',
        [value.term_id,value.group_id,value.school_year,value.role,value.secondary_role,value.name,value.academic_title||null,value.biography||null,value.sort_order,req.params.id]);
      await audit(conn,req.session.user,'update','person',Number(req.params.id),before,value);
      await conn.commit();
      res.json({ok:true});
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
  }));
  router.delete('/api/admin/yearbook/people/:id',auth,admin,asyncRoute(async(req,res)=>{const [rows]=await db.execute('SELECT * FROM yearbook_people WHERE id=?',[req.params.id]),before=one(rows);if(!before)return res.status(404).json({error:'Không tìm thấy nhân sự.'});const conn=await db.getConnection();try{await conn.beginTransaction();await conn.execute('DELETE FROM yearbook_people WHERE id=?',[req.params.id]);await audit(conn,req.session.user,'delete','person',Number(req.params.id),before,null);await conn.commit();if(before.portrait_stored_name)await fs.promises.unlink(path.join(yearbookRoot,path.basename(before.portrait_stored_name))).catch(()=>{});res.json({ok:true})}catch(error){await conn.rollback();throw error}finally{conn.release()}}));
  router.post('/api/admin/yearbook/people/:id/portrait',auth,admin,yearbookUpload.single('portrait'),asyncRoute(async(req,res)=>{if(!req.file)return res.status(400).json({error:'Chọn ảnh chân dung.'});const ext=path.extname(req.file.originalname).toLowerCase();if(!imageExtensions.has(ext)||!String(req.file.mimetype).startsWith('image/'))return res.status(415).json({error:'Chỉ hỗ trợ ảnh JPG, PNG hoặc WebP.'});const [rows]=await db.execute('SELECT * FROM yearbook_people WHERE id=?',[req.params.id]),before=one(rows);if(!before)return res.status(404).json({error:'Không tìm thấy nhân sự.'});const storedName=`person-${req.params.id}-${crypto.randomUUID()}${ext}`,file=path.join(yearbookRoot,storedName);await fs.promises.writeFile(file,req.file.buffer,{flag:'wx'});const conn=await db.getConnection();try{await conn.beginTransaction();await conn.execute('UPDATE yearbook_people SET portrait_stored_name=?,portrait_original_name=? WHERE id=?',[storedName,req.file.originalname,req.params.id]);await audit(conn,req.session.user,'upload_portrait','person',Number(req.params.id),{portrait_original_name:before.portrait_original_name},{portrait_original_name:req.file.originalname});await conn.commit();if(before.portrait_stored_name)await fs.promises.unlink(path.join(yearbookRoot,path.basename(before.portrait_stored_name))).catch(()=>{});res.json({ok:true})}catch(error){await conn.rollback();await fs.promises.unlink(file).catch(()=>{});throw error}finally{conn.release()}}));

  return router;
}

module.exports = { createYearbookRoutes };
