import { getStore } from "@netlify/blobs";

const store = getStore({ name: "sketchup-architects-battle", consistency: "strong" });
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
});
const code = () => String(Math.floor(1000 + Math.random() * 9000));
const clean = (v, n=50) => String(v || "").trim().slice(0,n);

export default async (request) => {
  if (request.method === "OPTIONS") return new Response("", {status:204});
  if (request.method !== "POST") return json({error:"Используйте POST."},405);
  let body;
  try { body = await request.json(); } catch { return json({error:"Некорректный запрос."},400); }
  const action = body.action;
  try {
    if (action === "create") {
      let roomCode = code();
      for (let i=0;i<8;i++) {
        if (!(await store.get(`room:${roomCode}`))) break;
        roomCode = code();
      }
      const hostToken = crypto.randomUUID();
      const room = { code:roomCode, title:clean(body.title,80)||"Архитекторы будущего",
        teacher:clean(body.teacher,60)||"Учитель", started:false, createdAt:Date.now(), players:{} };
      await store.setJSON(`room:${roomCode}`, room);
      await store.set(`host:${roomCode}`, hostToken);
      return json({room,hostToken});
    }
    const roomCode = clean(body.code,6);
    if (!/^\d{4}$/.test(roomCode)) return json({error:"Введите четырёхзначный код комнаты."},400);
    const key = `room:${roomCode}`;
    const room = await store.get(key,{type:"json"});
    if (!room) return json({error:"Комната не найдена. Проверьте код."},404);

    if (action === "get") return json({room});
    if (action === "join") {
      const id = clean(body.playerId,60), name = clean(body.name,30), team = clean(body.team,20);
      if (!id || !name) return json({error:"Введите имя игрока."},400);
      if (!["Молния","Кристалл","Дракон"].includes(team)) return json({error:"Выберите команду."},400);
      room.players[id] = room.players[id] || {id,name,team,score:0,answers:{}};
      room.players[id].name = name; room.players[id].team = team;
      await store.setJSON(key,room);
      return json({room});
    }
    if (action === "start" || action === "reset") {
      if (!body.hostToken) return json({error:"Нет разрешения учителя."},403);
      // Host token is stored separately and checked against room ownership.
      const saved = await store.get(`host:${roomCode}`);
      if (saved !== body.hostToken) return json({error:"Только учитель может управлять игрой."},403);
      if (action === "start") room.started = true;
      else { room.started = false; for (const p of Object.values(room.players)) {p.score=0;p.answers={};} }
      await store.setJSON(key,room);
      return json({room});
    }
    if (action === "answer") {
      const p = room.players[clean(body.playerId,60)];
      const q = Number(body.question);
      if (!p) return json({error:"Игрок не найден."},404);
      if (!room.started) return json({error:"Учитель ещё не запустил игру."},409);
      if (!Number.isInteger(q) || q<0 || q>4) return json({error:"Неизвестное задание."},400);
      if (p.answers[q] !== undefined) return json({error:"Ответ уже принят."},409);
      const correct = body.correct === true;
      const points = correct ? Math.min(10,Math.max(0,Number(body.points)||0)) : 0;
      p.answers[q] = {correct,points,at:Date.now()};
      p.score += points;
      await store.setJSON(key,room);
      return json({room});
    }
    return json({error:"Неизвестное действие."},400);
  } catch (e) {
    return json({error:"Ошибка хранения данных Netlify. Проверьте подключение Netlify Blobs и повторите попытку."},500);
  }
};