from flask import Flask, render_template_string, request
from flask_socketio import SocketIO, join_room, emit
import random
import string
import time
import threading

app = Flask(__name__)
app.config["SECRET_KEY"] = "change-this-secret"
socketio = SocketIO(app, cors_allowed_origins="*", async_mode="threading")

rooms = {}
rooms_lock = threading.RLock()

NIGHT_SECONDS = 120
MAX_PLAYERS = 2
ENTRANCES = ["در اصلی", "در پشتی", "پنجره چپ", "پنجره راست", "دریچه"]
MONSTER_NAMES = ["سایه", "نگهبان خاموش", "موجود مه‌آلود", "چشم سرخ", "مسافر تاریکی"]
TASKS = [
    "ژنراتور را دوباره راه‌اندازی کن",
    "فیوز اضطراری را پیدا و وصل کن",
    "سیگنال دوربین‌ها را بازیابی کن",
    "کد پنل امنیتی را وارد کن",
    "باتری پشتیبان را فعال کن",
    "سیستم هشدار را کالیبره کن",
    "نقشه خروج اضطراری را کامل کن",
]

def make_monster():
    return {
        "id": ''.join(random.choices(string.ascii_lowercase + string.digits, k=7)),
        "name": random.choice(MONSTER_NAMES),
        "entrance": random.choice(ENTRANCES),
        "progress": 0,
        "age": 0,
    }

def new_room():
    return {
        "players": {},
        "started": False,
        "night": 1,
        "time_left": NIGHT_SECONDS,
        "energy": 100.0,
        "doors": {"در اصلی": False, "در پشتی": False},
        "windows": {"پنجره چپ": False, "پنجره راست": False},
        "vent": False,
        "lights": True,
        "cameras": False,
        "alarm": False,
        "task": random.choice(TASKS),
        "task_done": False,
        "task_progress": 0,
        "task_target": 3,
        "monsters": [],
        "game_over": False,
        "won": False,
        "message": "منتظر بازیکن دوم...",
        "last_spawn": time.time(),
        "last_tick": time.time(),
    }

def public_state(code):
    room = rooms.get(code)
    if not room:
        return None
    return {
        "room": code,
        "players": list(room["players"].values()),
        "player_count": len(room["players"]),
        "started": room["started"],
        "night": room["night"],
        "time_left": max(0, int(room["time_left"])),
        "energy": round(room["energy"], 1),
        "doors": room["doors"],
        "windows": room["windows"],
        "vent": room["vent"],
        "lights": room["lights"],
        "cameras": room["cameras"],
        "alarm": room["alarm"],
        "task": room["task"],
        "task_done": room["task_done"],
        "task_progress": room["task_progress"],
        "task_target": room["task_target"],
        "monsters": room["monsters"],
        "game_over": room["game_over"],
        "won": room["won"],
        "message": room["message"],
    }

def broadcast(code):
    state = public_state(code)
    if state:
        socketio.emit("state", state, to=code)

def entrance_is_closed(room, entrance):
    if entrance in room["doors"]:
        return room["doors"][entrance]
    if entrance in room["windows"]:
        return room["windows"][entrance]
    if entrance == "دریچه":
        return room["vent"]
    return False

@app.route("/")
def index():
    return render_template_string(PAGE)

@socketio.on("join")
def on_join(data):
    if not isinstance(data, dict):
        emit("notice", "اطلاعات ورود نامعتبر است.")
        return
    name = str(data.get("name", "بازیکن")).strip()[:18] or "بازیکن"
    code = ''.join(c for c in str(data.get("room", "")).upper() if c.isalnum())[:8]
    with rooms_lock:
        if not code:
            code = ''.join(random.choices(string.ascii_uppercase + string.digits, k=5))
        if code not in rooms:
            rooms[code] = new_room()
        room = rooms[code]
        if request.sid in room["players"]:
            emit("joined", {"room": code, "number": room["players"][request.sid]["number"]})
            return
        if room["started"]:
            emit("notice", "این بازی شروع شده؛ یک اتاق تازه بسازید.")
            return
        if len(room["players"]) >= MAX_PLAYERS:
            emit("notice", "این اتاق دو بازیکن دارد و پر است.")
            return
        number = len(room["players"]) + 1
        room["players"][request.sid] = {"name": name, "number": number}
        join_room(code)
        room["message"] = f"{name} وارد پناهگاه شد."
    emit("joined", {"room": code, "number": number})
    broadcast(code)

@socketio.on("start")
def on_start(data):
    code = str((data or {}).get("room", "")).upper()
    with rooms_lock:
        room = rooms.get(code)
        if not room or request.sid not in room["players"]:
            return
        if len(room["players"]) != 2:
            emit("notice", "برای شروع، هر دو بازیکن باید وارد اتاق شوند.")
            return
        if room["started"]:
            return
        room["started"] = True
        room["last_tick"] = time.time()
        room["last_spawn"] = time.time()
        room["message"] = "شب اول آغاز شد. مراقب ورودی‌ها باشید!"
    broadcast(code)

@socketio.on("action")
def on_action(data):
    if not isinstance(data, dict):
        return
    code = str(data.get("room", "")).upper()
    action = str(data.get("action", ""))
    with rooms_lock:
        room = rooms.get(code)
        if not room or request.sid not in room["players"] or not room["started"] or room["game_over"]:
            return

        costs = {
            "در اصلی": 4, "در پشتی": 4,
            "پنجره چپ": 3, "پنجره راست": 3,
            "دریچه": 4, "چراغ": 2, "دوربین": 3, "هشدار": 3,
        }
        if action in costs:
            cost = costs[action]
            if room["energy"] < cost:
                room["message"] = "انرژی کافی نیست؛ ژنراتور را شارژ کنید."
            else:
                room["energy"] -= cost
                if action in room["doors"]:
                    room["doors"][action] = not room["doors"][action]
                elif action in room["windows"]:
                    room["windows"][action] = not room["windows"][action]
                elif action == "دریچه":
                    room["vent"] = not room["vent"]
                elif action == "چراغ":
                    room["lights"] = not room["lights"]
                elif action == "دوربین":
                    room["cameras"] = not room["cameras"]
                elif action == "هشدار":
                    room["alarm"] = not room["alarm"]
                room["message"] = f"وضعیت {action} تغییر کرد."
        elif action == "ژنراتور":
            room["energy"] = min(100, room["energy"] + 22)
            room["message"] = "شارژ اضطراری انجام شد."
        elif action == "task":
            if room["task_done"]:
                room["message"] = "این مأموریت قبلاً تکمیل شده است."
            else:
                room["task_progress"] += 1
                if room["task_progress"] >= room["task_target"]:
                    room["task_done"] = True
                    room["message"] = "مأموریت تکمیل شد؛ شب را دوام بیاورید!"
                else:
                    room["message"] = f"پیشرفت مأموریت: {room['task_progress']} از {room['task_target']}"
        elif action == "inspect":
            if room["monsters"]:
                m = room["monsters"][0]
                room["message"] = f"{m['name']} نزدیک {m['entrance']} دیده شده است."
            else:
                room["message"] = "فعلاً حرکتی در دوربین‌ها دیده نمی‌شود."
        else:
            return
    broadcast(code)

@socketio.on("disconnect")
def on_disconnect():
    with rooms_lock:
        for code, room in list(rooms.items()):
            if request.sid in room["players"]:
                player = room["players"].pop(request.sid)
                room["message"] = f"{player['name']} از اتاق خارج شد."
                if not room["players"]:
                    del rooms[code]
                else:
                    broadcast(code)
                break

def game_loop():
    while True:
        socketio.sleep(1)
        now = time.time()
        with rooms_lock:
            codes = list(rooms.keys())
            for code in codes:
                room = rooms.get(code)
                if not room or not room["started"] or room["game_over"]:
                    continue
                elapsed = max(0, min(2, now - room["last_tick"]))
                room["last_tick"] = now
                room["time_left"] -= elapsed

                # مصرف تدریجی برق تجهیزات روشن
                drain = 0.10
                drain += 0.12 if room["lights"] else 0
                drain += 0.18 if room["cameras"] else 0
                drain += 0.10 if room["alarm"] else 0
                drain += 0.08 * sum(room["doors"].values())
                drain += 0.06 * sum(room["windows"].values())
                drain += 0.08 if room["vent"] else 0
                room["energy"] = max(0, room["energy"] - drain * elapsed)

                if room["energy"] <= 0:
                    room["lights"] = room["cameras"] = room["alarm"] = False
                    room["doors"] = {k: False for k in room["doors"]}
                    room["windows"] = {k: False for k in room["windows"]}
                    room["vent"] = False
                    room["message"] = "برق قطع شد؛ تجهیزات خاموش شدند!"

                # ظهور چند هیولا از ورودی‌های مختلف
                spawn_interval = max(7, 15 - room["night"])
                if now - room["last_spawn"] >= spawn_interval and len(room["monsters"]) < 4:
                    room["monsters"].append(make_monster())
                    room["last_spawn"] = now
                    room["message"] = "هشدار! حرکت تازه‌ای اطراف پناهگاه دیده شد."

                for monster in list(room["monsters"]):
                    monster["age"] += elapsed
                    monster["progress"] += elapsed * (0.55 + room["night"] * 0.035)
                    if room["alarm"] and room["energy"] > 0:
                        monster["progress"] = max(0, monster["progress"] - 0.15 * elapsed)
                    if monster["progress"] >= 100:
                        if entrance_is_closed(room, monster["entrance"]):
                            room["monsters"].remove(monster)
                            room["energy"] = max(0, room["energy"] - 5)
                            room["message"] = f"خطر از {monster['entrance']} دفع شد؛ ۵ واحد انرژی مصرف شد."
                        else:
                            room["game_over"] = True
                            room["won"] = False
                            room["message"] = f"{monster['name']} از {monster['entrance']} وارد شد؛ بازی تمام شد!"
                            break

                if room["game_over"]:
                    broadcast(code)
                    continue

                if room["time_left"] <= 0:
                    if not room["task_done"]:
                        room["game_over"] = True
                        room["message"] = "مأموریت شب انجام نشد؛ موجود دیگری وارد پناهگاه شد!"
                    elif room["night"] >= 7:
                        room["game_over"] = True
                        room["won"] = True
                        room["message"] = "شما هفت شب را با موفقیت پشت سر گذاشتید!"
                    else:
                        room["night"] += 1
                        room["time_left"] = NIGHT_SECONDS
                        room["task"] = random.choice(TASKS)
                        room["task_done"] = False
                        room["task_progress"] = 0
                        room["task_target"] = random.randint(2, 4)
                        room["monsters"] = []
                        room["last_spawn"] = now
                        room["energy"] = min(100, room["energy"] + 18)
                        room["message"] = f"شب {room['night']} آغاز شد؛ مأموریت تازه دریافت شد."
                broadcast(code)

PAGE = r"""
<!doctype html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>SEVEN NIGHTS — پناهگاه</title>
<script src="https://cdn.socket.io/4.7.5/socket.io.min.js"></script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r152/three.min.js"></script>
<style>
*{box-sizing:border-box} body{margin:0;background:#05070d;color:#e8edf5;font-family:Tahoma,Arial,sans-serif}
header{text-align:center;padding:18px 10px;background:linear-gradient(#111827,#070a12);border-bottom:1px solid #293449}
h1{margin:4px;color:#e84a5f;letter-spacing:4px;text-shadow:0 0 18px #9b1c34}
.sub{color:#8e9bb0;font-size:12px}
.wrap{max-width:1180px;margin:auto;padding:14px;display:grid;grid-template-columns: minmax(0,1.6fr) minmax(280px,1fr);gap:14px}
.panel{background:#111827;border:1px solid #293449;border-radius:12px;padding:14px;box-shadow:0 8px 30px #0008}
#login{max-width:440px;margin:35px auto;text-align:center}
input{width:100%;padding:12px;margin:7px 0;background:#080e19;color:white;border:1px solid #39475e;border-radius:7px}
button{border:1px solid #6f2938;background:#5e1828;color:white;border-radius:7px;padding:10px 12px;margin:4px;cursor:pointer;font-weight:bold}
button:hover{background:#9e263e}button:disabled{opacity:.35;cursor:not-allowed}
#scene{width:100%;height:430px;display:block;background:#080c14;border-radius:9px;overflow:hidden}
.stats{display:flex;flex-wrap:wrap;gap:7px;margin:8px 0}.stat{background:#080e19;padding:9px 12px;border-radius:7px;border:1px solid #263349;font-size:13px}
.bar{height:10px;background:#293449;border-radius:10px;overflow:hidden;margin:7px 0}.bar>div{height:100%;background:#20b77a;width:100%;transition:width .3s}
.red{color:#ff6677}.green{color:#49d99a}.muted{color:#91a0b7;font-size:12px}
.controls{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px}
.controls button{margin:2px;min-height:42px}
#feed{min-height:42px;color:#ffd27a;line-height:1.8}
#monsterList{font-size:13px;line-height:1.9}
#game{display:none}
@media(max-width:800px){.wrap{grid-template-columns:1fr}#scene{height:320px}}
</style>
</head>
<body>
<header><h1>SEVEN NIGHTS</h1><div class="sub">پناهگاه خاموش • همکاری دونفره • هفت شب بقا</div></header>
<div id="login" class="panel">
<h2>ورود به پناهگاه</h2>
<input id="playerName" maxlength="18" placeholder="نام بازیکن">
<input id="roomCodeInput" maxlength="8" placeholder="کد اتاق؛ برای ساخت اتاق خالی بگذار">
<button onclick="joinGame()">ساخت اتاق / ورود</button>
<p class="muted">برای بازی دونفره، کد اتاق را با بازیکن دوم به اشتراک بگذارید.</p>
<div id="loginNotice" class="red"></div>
</div>

<div id="game" class="wrap">
<section class="panel">
<div class="stats">
<div class="stat">اتاق: <b id="roomCode">-----</b></div>
<div class="stat">شب: <b id="night">1</b> / 7</div>
<div class="stat">زمان: <b id="timer">120</b> ثانیه</div>
<div class="stat">بازیکنان: <b id="players">0/2</b></div>
</div>
<canvas id="scene"></canvas>
<p class="muted">نمای سه‌بعدی پناهگاه؛ هیولاها از ورودی‌های مختلف نزدیک می‌شوند.</p>
<div class="stats"><div class="stat">انرژی: <b id="energy">100</b>%</div></div>
<div class="bar"><div id="energyBar"></div></div>
<div id="feed">منتظر بازیکن دوم...</div>
<button id="startBtn" onclick="startGame()">شروع هفت شب</button>
</section>

<aside>
<div class="panel">
<h3>ماموریت امشب</h3>
<p id="taskText">—</p>
<p>پیشرفت: <b id="taskProgress">0/3</b></p>
<button data-action="task">انجام مرحله مأموریت</button>
<p class="muted">برای تکمیل هر مأموریت، چند مرحله همکاری لازم است.</p>
</div>
<div class="panel">
<h3>کنترل تجهیزات برقی</h3>
<div class="controls">
<button data-action="در اصلی">در اصلی</button>
<button data-action="در پشتی">در پشتی</button>
<button data-action="پنجره چپ">پنجره چپ</button>
<button data-action="پنجره راست">پنجره راست</button>
<button data-action="دریچه">دریچه تهویه</button>
<button data-action="چراغ">چراغ‌ها</button>
<button data-action="دوربین">دوربین‌ها</button>
<button data-action="هشدار">سیستم هشدار</button>
<button data-action="ژنراتور">شارژ ژنراتور +۲۲</button>
<button data-action="inspect">بررسی دوربین</button>
</div>
<p class="muted">هر بار روشن/بسته‌کردن تجهیزات انرژی مصرف می‌کند؛ تجهیزات فعال نیز برق را آرام‌آرام کاهش می‌دهند.</p>
</div>
<div class="panel">
<h3>ردیاب موجودات</h3>
<div id="monsterList" class="muted">هنوز حرکتی شناسایی نشده است.</div>
</div>
</aside>
</div>

<script>
const socket = io();
let roomCode = "";
let latestState = null;
let scene, camera, renderer, monsterMeshes = [];
let doorMeshes = {};
let lamp;

function joinGame(){
 const name=document.getElementById('playerName').value.trim();
 if(!name){document.getElementById('loginNotice').innerText='نام بازیکن را وارد کنید.';return;}
 socket.emit('join',{name,room:document.getElementById('roomCodeInput').value.trim()});
}
socket.on('joined',d=>{
 roomCode=d.room;
 document.getElementById('roomCode').innerText=roomCode;
 document.getElementById('login').style.display='none';
 document.getElementById('game').style.display='grid';
 init3D();
});
socket.on('notice',m=>{document.getElementById('loginNotice').innerText=m;});
function startGame(){socket.emit('start',{room:roomCode});}
document.querySelectorAll('[data-action]').forEach(b=>b.addEventListener('click',()=>socket.emit('action',{room:roomCode,action:b.dataset.action})));

function init3D(){
 const canvas=document.getElementById('scene');
 scene=new THREE.Scene();
 scene.background=new THREE.Color(0x080d16);
 scene.fog=new THREE.Fog(0x080d16,10,26);
 camera=new THREE.PerspectiveCamera(55,canvas.clientWidth/canvas.clientHeight,0.1,100);
 camera.position.set(0,5.6,10.5);
 camera.lookAt(0,1,0);
 renderer=new THREE.WebGLRenderer({canvas,antialias:true});
 renderer.setPixelRatio(Math.min(devicePixelRatio,2));
 renderer.setSize(canvas.clientWidth,canvas.clientHeight,false);
 scene.add(new THREE.HemisphereLight(0x8fa6c9,0x15101a,1.25));
 const point=new THREE.PointLight(0xffd18a,2.1,13);point.position.set(0,4,0);scene.add(point);lamp=point;
 const floor=new THREE.Mesh(new THREE.BoxGeometry(12,.25,9),new THREE.MeshStandardMaterial({color:0x252b35,roughness:.9}));
 floor.position.y=-.15;scene.add(floor);
 const back=new THREE.Mesh(new THREE.BoxGeometry(12,5,.3),new THREE.MeshStandardMaterial({color:0x202938}));
 back.position.set(0,2.35,-4.4);scene.add(back);
 const left=new THREE.Mesh(new THREE.BoxGeometry(.3,5,9),new THREE.MeshStandardMaterial({color:0x182130}));
 left.position.set(-6,2.35,0);scene.add(left);
 const right=left.clone();right.position.x=6;scene.add(right);
 const roof=new THREE.Mesh(new THREE.BoxGeometry(12,.25,9),new THREE.MeshStandardMaterial({color:0x111722}));
 roof.position.y=4.9;scene.add(roof);
 const doorMat=new THREE.MeshStandardMaterial({color:0x75452f,roughness:.8});
 const door1=new THREE.Mesh(new THREE.BoxGeometry(1.6,3,.18),doorMat);door1.position.set(-2,1.5,-4.2);scene.add(door1);doorMeshes['در اصلی']=door1;
 const door2=new THREE.Mesh(new THREE.BoxGeometry(1.6,3,.18),doorMat);door2.position.set(2,1.5,-4.2);scene.add(door2);doorMeshes['در پشتی']=door2;
 const winMat=new THREE.MeshStandardMaterial({color:0x1b6680,metalness:.4,roughness:.2,emissive:0x082b44});
 [['پنجره چپ',-5.8],['پنجره راست',5.8]].forEach(([n,x])=>{let w=new THREE.Mesh(new THREE.BoxGeometry(.15,1.5,2),winMat);w.position.set(x,2,0);scene.add(w);doorMeshes[n]=w;});
 const vent=new THREE.Mesh(new THREE.BoxGeometry(1.4,.15,.8),new THREE.MeshStandardMaterial({color:0x68717d,metalness:.7}));
 vent.position.set(0,4.7,-1);scene.add(vent);doorMeshes['دریچه']=vent;
 const desk=new THREE.Mesh(new THREE.BoxGeometry(3,.25,1.2),new THREE.MeshStandardMaterial({color:0x493729}));
 desk.position.set(0,1,-1.7);scene.add(desk);
 const screen=new THREE.Mesh(new THREE.BoxGeometry(1.3,.8,.08),new THREE.MeshStandardMaterial({color:0x0b2630,emissive:0x063d4b}));
 screen.position.set(0,1.7,-2.1);scene.add(screen);
 const grid=new THREE.GridHelper(12,12,0x344256,0x202b3b);grid.position.y=.01;scene.add(grid);
 window.addEventListener('resize',resize3D);
 animate3D();
}
function resize3D(){
 if(!renderer)return;
 const c=document.getElementById('scene');
 camera.aspect=c.clientWidth/c.clientHeight;camera.updateProjectionMatrix();
 renderer.setSize(c.clientWidth,c.clientHeight,false);
}
function makeMonsterMesh(){
 const g=new THREE.Group();
 const mat=new THREE.MeshStandardMaterial({color:0x11131b,roughness:.95,emissive:0x270b18});
 const body=new THREE.Mesh(new THREE.CapsuleGeometry(.42,.9,4,8),mat);body.position.y=1.05;g.add(body);
 const eyeMat=new THREE.MeshBasicMaterial({color:0xff334f});
 [-.16,.16].forEach(x=>{let eye=new THREE.Mesh(new THREE.SphereGeometry(.055,8,8),eyeMat);eye.position.set(x,1.35,.37);g.add(eye);});
 scene.add(g);return g;
}
function update3D(s){
 if(!scene)return;
 Object.entries(doorMeshes).forEach(([name,mesh])=>{
  let closed=false;
  if(s.doors[name]!==undefined)closed=s.doors[name];
  else if(s.windows[name]!==undefined)closed=s.windows[name];
  else if(name==='دریچه')closed=s.vent;
  mesh.material.emissive=new THREE.Color(closed?0x183d25:0x000000);
 });
 lamp.intensity=s.lights?2.1:.12;
 while(monsterMeshes.length<s.monsters.length)monsterMeshes.push(makeMonsterMesh());
 while(monsterMeshes.length>s.monsters.length){scene.remove(monsterMeshes.pop());}
 s.monsters.forEach((m,i)=>{
  const mesh=monsterMeshes[i];
  const positions={'در اصلی':[-2,0,-3.3],'در پشتی':[2,0,-3.3],'پنجره چپ':[-5,0,0],'پنجره راست':[5,0,0],'دریچه':[0,2.5,-2.5]};
  const p=positions[m.entrance]||[0,0,-3];
  const t=Math.min(1,m.progress/100);
  mesh.position.set(p[0]*(1-t),p[1]*(1-t),p[2]*(1-t));
  mesh.scale.setScalar(0.8+Math.min(.5,m.progress/200));
 });
}
function animate3D(){
 requestAnimationFrame(animate3D);
 if(!renderer)return;
 if(scene)scene.rotation.y=Math.sin(Date.now()*.00018)*.012;
 renderer.render(scene,camera);
}
socket.on('state',s=>{
 latestState=s;
 document.getElementById('night').innerText=s.night;
 document.getElementById('timer').innerText=s.time_left;
 document.getElementById('energy').innerText=Math.round(s.energy);
 document.getElementById('energyBar').style.width=s.energy+'%';
 document.getElementById('players').innerText=s.player_count+'/2';
 document.getElementById('taskText').innerText=s.task;
 document.getElementById('taskProgress').innerText=s.task_progress+'/'+s.task_target+(s.task_done?' — تکمیل شد':'');
 document.getElementById('feed').innerText=s.message;
 document.getElementById('startBtn').disabled=s.started||s.player_count!==2;
 document.querySelectorAll('[data-action]').forEach(b=>b.disabled=!s.started||s.game_over);
 document.getElementById('monsterList').innerHTML=s.monsters.length?s.monsters.map(m=>`${m.name} — ${m.entrance} — نزدیک‌شدن: ${Math.floor(m.progress)}٪`).join('<br>'):'هنوز حرکتی شناسایی نشده است.';
 update3D(s);
 if(s.game_over){
  document.getElementById('feed').innerText=s.won?'🏆 پیروزی! هر هفت شب را دوام آوردید.': 'پایان بازی: '+s.message;
 }
});
socket.on('disconnect',()=>{document.getElementById('feed').innerText='ارتباط با سرور قطع شد.';});
</script>
</body>
</html>
"""

if __name__ == "__main__":
    socketio.start_background_task(game_loop)
    print("SEVEN NIGHTS 3D is running at http://127.0.0.1:5000")
    socketio.run(app, host="0.0.0.0", port=5000, debug=False, use_reloader=False)
