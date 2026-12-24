const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const routes = require('../src/routes/checkin');
const { auth } = require('../src/middleware/auth');
const { asyncRoute } = require('../src/routes/utils');

test('attendance permissions, ID validation and confirmation', async t => {
  let assigned=false, owned=false, role = 'member', students = new Set(['20241221']);
  const records = [];
  const db = {
    async execute(sql, args) {
      if (sql.includes('JOIN user_roles')) return [[{primary_role:'member',role}]];
      if (sql.includes('AND created_by=?')) return [owned?[{id:1}]:[]];
      if (sql.includes('SELECT user_id FROM checkin_operators')) return [assigned?[{user_id:1}]:[]];
      if (sql.includes('FOR UPDATE')) return [[{status:'active',capacity:1}]];
      if (sql.startsWith('SELECT id FROM checkin_participants')) return [students.has(args[1])?[{id:1}]:[]];
      if (sql.includes('total FROM')) return [[{total:students.size}]];
      if (sql.startsWith('INSERT INTO checkin_participants')) {
        records.push(args[2]);
        students.add(args[1]);
        return [{}];
      }
      return [[]];
    },
    async getConnection() { return this; },
    async beginTransaction() {}, async commit() {}, async rollback() {}, release() {}
  };
  const app = express();
  app.use(express.json());
  app.use((req,res,next)=>{ req.session={user:{id:1}}; next(); });
  app.use(routes({db,auth,asyncRoute}));
  const server = app.listen(0,'127.0.0.1');
  t.after(()=>server.close());
  await new Promise(resolve=>server.once('listening',resolve));
  const url = 'http://127.0.0.1:'+server.address().port+'/api/checkin/events';
  const post = (action,data)=>fetch(url+'/1/'+action,{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)
  });
  assert.deepEqual(await (await fetch(url+'/active')).json(),[]);
  assert.equal((await fetch(url,{method:'POST'})).status,403);
  assert.equal((await fetch(url+'/operators')).status,403);
  role='checkin-admin';
  for (const [suffix,method] of [['/history','GET'],['/history?format=xlsx','GET'],['/operators','GET'],['','PUT'],['','DELETE']]) {
    assert.equal((await fetch(url+'/1'+suffix,{method})).status,403);
  }
  owned=true;
  assert.equal((await fetch(url+'/1/history')).status,200);
  role='checkin-operator';
  assert.equal((await fetch(url+'/1',{method:'DELETE'})).status,403);
  assert.equal((await fetch(url+'/1/history')).status,403);
  for (const student_id of ['2024123','2024123456','19241221','2024122x']) {
    assert.equal((await post('preview',{student_id,method:'qr'})).status,400);
  }
  const data = {student_id:'202512345',method:'qr'};
  assert.equal((await post('preview',data)).status,403);
  assert.equal((await post('record',data)).status,403);
  role='member';
  assigned=true;
  const preview = await (await post('preview',data)).json();
  assert.deepEqual(preview,{repeat:false,full:true,student_count:1});
  for (const method of ['qr','qr','manual']) {
    const response = await post('record',{...data,method});
    assert.equal(response.status,200);
    assert.deepEqual(await response.json(),{repeat:records.length>1,full:true,student_count:2});
  }
  assert.equal((await (await post('preview',data)).json()).repeat,true);
  assert.deepEqual(records,['qr','qr','manual']);
});
