const express = require('express');
const { createClient } = require('@supabase/supabase-js');
const crypto = require('crypto');

const app = express();
app.use(express.json({limit:'32kb'}));
app.use(express.static('public'));

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY environment variables.');
  process.exit(1);
}
const db = createClient(url, key, {auth:{persistSession:false}});
const code = () => crypto.randomBytes(3).toString('hex').toUpperCase();
const token = () => crypto.randomBytes(24).toString('hex');
const cleanName = v => String(v||'').trim().replace(/\s+/g,' ').slice(0,32);

async function roomByCode(roomCode) {
  const {data,error}=await db.from('santa_rooms').select('*').eq('code',roomCode).maybeSingle();
  if(error) throw error; return data;
}
async function memberByToken(roomId, memberToken) {
  const {data,error}=await db.from('santa_members').select('*').eq('room_id',roomId).eq('token',memberToken).maybeSingle();
  if(error) throw error; return data;
}
function safeRoom(room,members) {
  return {code:room.code,creator_name:room.creator_name,budget:room.budget,event_date:room.event_date,
    started:room.started,members:members.map(m=>({name:m.name, is_creator:m.is_creator}))};
}
app.post('/api/rooms', async (req,res)=>{
 try {
  const name=cleanName(req.body.name); if(!name) return res.status(400).json({error:'Введите имя организатора.'});
  let roomCode; for(let i=0;i<8;i++){roomCode=code();if(!(await roomByCode(roomCode)))break;}
  const creatorToken=token();
  const {data:room,error}=await db.from('santa_rooms').insert({code:roomCode,creator_name:name,budget:'до 2000 ₽',event_date:null,started:false}).select().single();
  if(error) throw error;
  const {data:member,error:memberError}=await db.from('santa_members').insert({room_id:room.id,name,token:creatorToken,is_creator:true}).select().single();
  if(memberError) throw memberError;
  res.json({room_code:roomCode,member_token:creatorToken});
 } catch(e){console.error(e);res.status(500).json({error:'Не удалось создать комнату.'});}
});
app.post('/api/rooms/:code/join',async(req,res)=>{
 try{
  const room=await roomByCode(req.params.code.toUpperCase());if(!room)return res.status(404).json({error:'Комната не найдена.'});
  if(room.started)return res.status(409).json({error:'Жеребьёвка уже проведена, вход закрыт.'});
  const name=cleanName(req.body.name);if(!name)return res.status(400).json({error:'Введите имя.'});
  const {data:existing,error:lookupError}=await db.from('santa_members').select('id').eq('room_id',room.id).ilike('name',name).maybeSingle();
  if(lookupError)throw lookupError;if(existing)return res.status(409).json({error:'Такое имя уже участвует.'});
  const memberToken=token();
  const {error}=await db.from('santa_members').insert({room_id:room.id,name,token:memberToken,is_creator:false});
  if(error)throw error;
  res.json({member_token:memberToken});
 }catch(e){console.error(e);res.status(500).json({error:'Не удалось присоединиться.'});}
});
app.get('/api/rooms/:code',async(req,res)=>{
 try{
  const room=await roomByCode(req.params.code.toUpperCase());if(!room)return res.status(404).json({error:'Комната не найдена.'});
  const {data:members,error}=await db.from('santa_members').select('name,is_creator').eq('room_id',room.id).order('created_at');
  if(error)throw error;res.json(safeRoom(room,members));
 }catch(e){console.error(e);res.status(500).json({error:'Ошибка загрузки комнаты.'});}
});
app.patch('/api/rooms/:code/settings',async(req,res)=>{
 try{
  const room=await roomByCode(req.params.code.toUpperCase());if(!room)return res.status(404).json({error:'Комната не найдена.'});
  const actor=await memberByToken(room.id,req.headers['x-member-token']);if(!actor||!actor.is_creator)return res.status(403).json({error:'Только организатор может менять настройки.'});
  if(room.started)return res.status(409).json({error:'Настройки нельзя менять после жеребьёвки.'});
  const budget=String(req.body.budget||'до 2000 ₽').slice(0,40);
  const eventDate=req.body.event_date||null;
  const {error}=await db.from('santa_rooms').update({budget,event_date:eventDate}).eq('id',room.id);
  if(error)throw error;res.json({ok:true});
 }catch(e){console.error(e);res.status(500).json({error:'Не удалось сохранить настройки.'});}
});
app.post('/api/rooms/:code/draw',async(req,res)=>{
 try{
  const room=await roomByCode(req.params.code.toUpperCase());if(!room)return res.status(404).json({error:'Комната не найдена.'});
  const actor=await memberByToken(room.id,req.headers['x-member-token']);if(!actor||!actor.is_creator)return res.status(403).json({error:'Жеребьёвку запускает организатор.'});
  if(room.started)return res.status(409).json({error:'Жеребьёвка уже проведена.'});
  const {data:members,error}=await db.from('santa_members').select('id').eq('room_id',room.id);
  if(error)throw error;if(members.length<3)return res.status(400).json({error:'Нужно минимум 3 участника.'});
  // Shuffle recipients until no one is assigned themselves (derangement).
  let targets;
  do { targets=[...members]; for(let i=targets.length-1;i>0;i--){const j=crypto.randomInt(i+1);[targets[i],targets[j]]=[targets[j],targets[i]];} }
  while(members.some((m,i)=>m.id===targets[i].id));
  for(let i=0;i<members.length;i++){
    const {error:updateError}=await db.from('santa_members').update({assigned_member_id:targets[i].id}).eq('id',members[i].id);
    if(updateError)throw updateError;
  }
  const {error:roomError}=await db.from('santa_rooms').update({started:true}).eq('id',room.id);if(roomError)throw roomError;
  res.json({ok:true});
 }catch(e){console.error(e);res.status(500).json({error:'Не удалось провести жеребьёвку.'});}
});
app.get('/api/rooms/:code/my-recipient',async(req,res)=>{
 try{
  const room=await roomByCode(req.params.code.toUpperCase());if(!room)return res.status(404).json({error:'Комната не найдена.'});
  if(!room.started)return res.status(409).json({error:'Жеребьёвка ещё не проведена.'});
  const me=await memberByToken(room.id,req.headers['x-member-token']);if(!me)return res.status(403).json({error:'Не удалось подтвердить участника.'});
  if(!me.assigned_member_id)return res.status(404).json({error:'Назначение не найдено.'});
  const {data:recipient,error}=await db.from('santa_members').select('name').eq('id',me.assigned_member_id).single();
  if(error)throw error;res.json({recipient:recipient.name});
 }catch(e){console.error(e);res.status(500).json({error:'Не удалось получить назначение.'});}
});
app.get('/api/rooms/:code/settings',async(req,res)=>{
 try{const room=await roomByCode(req.params.code.toUpperCase());if(!room)return res.status(404).end();
 const actor=await memberByToken(room.id,req.headers['x-member-token']);if(actor&&actor.is_creator)return res.status(204).end();return res.status(403).end();
 }catch(e){console.error(e);res.status(500).end();}
});
app.get('/health',(req,res)=>res.send('ok'));
const port=process.env.PORT||3000;
app.listen(port,()=>console.log(`Secret Santa server listening on ${port}`));
