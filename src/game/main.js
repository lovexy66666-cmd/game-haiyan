import '../style.css';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as THREE from 'three';
import { renderer, camera, camPos, camLook } from '../core/renderer.js';
import { clamp, lerp, worldPoint, distance, roomAt, nearEastCave, closestRoad, surfaceAt, movePlayer, nearNode, newAdventure, readLog, turnRing, enterCave, leaveCave, readCaveBrief, setWaterValve, changeCargo, switchRail, pushCart, prismTrace, rotatePrism, awakenHeart, rotateLens, lightBeacon, boardBoat, optionalRecord, useSecret, tickAdventure, objective, roadOpen, navigationRoute, recoverAdventure, packAdventure, restoreAdventure, LEVEL, NODES, ROADS } from '../data/level.js';
import { MODEL_IDS, MAP_IMAGES } from '../data/assets.js';
import { makeKeeper, initKeeperLocomotion, updateKeeperLocomotion } from '../entities/keeper.js';
import { color, mesh, label, registerAsset, WORLD } from '../world/primitives.js';
import { makeWorlds, updateWorld } from '../world/builders.js';


var SAVE_KEY='sea-eye-tripo-island-map-v4',stored=null;
try{stored=restoreAdventure(localStorage.getItem(SAVE_KEY));}catch(error){}
var S=stored||newAdventure(),state='title',ready=false,keys={},autoWalk=null,clock=0,lastSave=0,noticeUntil=0;
var previewSpot=null,viewLayer='island',returnMode='play',mapLayer='island',puzzleKind=null,puzzleButtons={},drag=null,yaw=0,overviewYaw=0,overviewZoom=1,followDistance=10.5;
var keeper,keeperShadow,routeLine=null,routeKey='',goalMarker=null,frame=0,oldFlags='',transitioning=false,dialogReturnAction=null;
function el(id){return document.getElementById(id);}

var referenceImages={};['island','cave'].forEach(function(layer){var img=new Image();referenceImages[layer]=img;img.onload=function(){drawMini();if(state==='map'&&mapLayer===layer)drawFullMap();};img.src=MAP_IMAGES[layer];});
var audioContext;
function tone(frequency,duration){try{audioContext=audioContext||new (window.AudioContext||window.webkitAudioContext)();if(audioContext.state==='suspended')audioContext.resume();var o=audioContext.createOscillator(),g=audioContext.createGain();o.frequency.value=frequency;g.gain.setValueAtTime(.045,audioContext.currentTime);g.gain.exponentialRampToValueAtTime(.001,audioContext.currentTime+(duration||.3));o.connect(g);g.connect(audioContext.destination);o.start();o.stop(audioContext.currentTime+(duration||.3));}catch(error){}}
function chime(){tone(330,.4);setTimeout(function(){tone(495,.6);},130);}
function notice(text){el('notice').textContent=text;noticeUntil=clock+6;el('notice').classList.add('show');}
function save(){try{localStorage.setItem(SAVE_KEY,packAdventure(S));}catch(error){}}
function setMode(mode){state=mode;document.body.dataset.mode=mode;keys={};if(mode!=='play')autoWalk=null;}
function snapCamera(){camPos.set(S.x+Math.sin(yaw)*followDistance,S.y+8.6,S.z+Math.cos(yaw)*followDistance);camLook.set(S.x,S.y+1,S.z);}
function currentLayer(){return ['title','preview'].includes(state)?viewLayer:S.layer;}
function startLabel(){return stored||S.elapsed>0||S.discovered.length>1?'继续探索':'从码头开始探索';}
function showTitle(){setMode('title');el('title').hidden=false;el('view-tools').hidden=true;el('start').textContent=startLabel();viewLayer='island';previewSpot=null;}
function preview(layer){if(!ready)return;viewLayer=layer;setMode('preview');el('title').hidden=true;el('view-tools').hidden=false;el('view-close').textContent='返回开始界面';overviewYaw=0;overviewZoom=1;previewSpot=null;camPos.set(0,52,34);camLook.set(0,2,layer==='cave'?-5:0);}
function environmentView(layer,spot){
  if(!spot)return {target:new THREE.Vector3(0,1.8,layer==='cave'?-5:0),height:52,radius:34};
  var n=NODES[spot],x=n.x,y=n.y,z=n.z;
  if(spot==='water')return {target:new THREE.Vector3(x+1,y+1,z-4.2),position:new THREE.Vector3(x+6,y+12,z+13)};
  if(spot==='crystal'){var p=WORLD.dynamic.crystalStage;return {target:new THREE.Vector3(p.x,p.y+1.5,p.z),position:new THREE.Vector3(p.x+5,p.y+13,p.z+17)};}
  if(spot==='sanctuary'){var p=worldPoint([.5,.476,3.4]);return {target:new THREE.Vector3(p.x,p.y+1.7,p.z),position:new THREE.Vector3(p.x+9,p.y+12,p.z+16)};}
  if(spot==='mine')return {target:new THREE.Vector3(x,y+1,z-3),position:new THREE.Vector3(x+8,y+11,z+13)};
  if(spot==='i_cross'){var p=worldPoint([.49,.36,1.1]);return {target:new THREE.Vector3(p.x,p.y+1,p.z),position:new THREE.Vector3(p.x+13,p.y+15,p.z+19)};}
  if(spot==='dock')return {target:new THREE.Vector3(x-1,y+1,z+1),position:new THREE.Vector3(x+9,y+10,z+14)};
  if(spot==='camp')return {target:new THREE.Vector3(x,y+.8,z),position:new THREE.Vector3(x+8,y+11,z+15)};
  return {target:new THREE.Vector3(x,y+1.8,z-1),position:new THREE.Vector3(x+7,y+8,z+12)};
}
function previewScene(id){
  if(!ready)return;preview(NODES[id].layer);previewSpot=id;var view=environmentView(viewLayer,id);camPos.copy(view.position);camLook.copy(view.target);notice('场景预览 · '+NODES[id].name+'。拖动旋转，滚轮缩放。');
}
function start(){if(!ready)return;setMode('play');el('title').hidden=true;el('view-tools').hidden=true;yaw=0;snapCamera();notice(objective(S).detail);tone(440,.12);save();}
function restartAdventure(){
  if(!ready||transitioning)return;
  if(el('dialog').open)el('dialog').close();dialogReturnAction=null;
  S=newAdventure();stored=null;setMode('play');
  ['title','puzzle','map-panel','ending','view-tools'].forEach(function(id){el(id).hidden=true;});
  previewSpot=null;viewLayer='island';mapLayer='island';returnMode='play';puzzleKind=null;puzzleButtons={};drag=null;
  yaw=0;overviewYaw=0;overviewZoom=1;followDistance=10.5;oldFlags='';routeKey='';lastSave=clock;
  el('fade').style.opacity='0';
  var boat=WORLD.dynamic.boat;if(boat){boat.root.position.copy(boat.origin);boat.root.rotation.z=0;}
  if(keeper){keeper.rotation.y=Math.PI;initKeeperLocomotion(keeper);}
  updateWorld(S,0,clock,state);animateKeeper(0);snapCamera();refreshHUD();drawMini();updateRoute();
  renderer.shadowMap.needsUpdate=true;el('start').textContent=startLabel();save();
  notice('新冒险已开始。先去沙滩营地阅读守灯日志、带上提灯。');
}
function requestRestart(){
  if(!ready||transitioning)return;var previous=state;
  dialog('重新开始这段冒险','<p>将从码头重新出发，人物位置、已解开的机关和探索记录都会重置，并覆盖本次冒险的自动存档。</p>',[{label:'取消，保留进度',action:closeDialog},{label:'从码头重新开始',action:restartAdventure}],'新的冒险');
  dialogReturnAction=previous==='dialog'?pause:function(){setMode(previous);};
}
function overview(){if(state==='play'){setMode('overview');el('view-tools').hidden=false;el('view-close').textContent='返回人物视角';overviewYaw=0;overviewZoom=1;}else if(state==='overview'){setMode('play');el('view-tools').hidden=true;snapCamera();}}
function closeView(){if(state==='preview')showTitle();else if(state==='overview'){setMode('play');el('view-tools').hidden=true;snapCamera();}}
function transition(action){
  if(transitioning)return;transitioning=true;autoWalk=null;setMode('fade');el('fade').style.opacity='1';
  setTimeout(function(){action();S.pin=null;setMode('play');yaw=0;snapCamera();el('fade').style.opacity='0';transitioning=false;save();notice(objective(S).detail);renderer.shadowMap.needsUpdate=true;},320);
}
function dialog(title,body,buttons,eyebrow){
  dialogReturnAction=null;if(el('dialog').open)el('dialog').close();setMode('dialog');el('dialog-title').textContent=title;el('dialog-eyebrow').textContent=eyebrow||'守灯人的记录';el('dialog-body').innerHTML=body;el('dialog-actions').replaceChildren();
  (buttons||[{label:'返回探索',action:closeDialog}]).forEach(function(item){var b=document.createElement('button');b.textContent=item.label;b.onclick=item.action;el('dialog-actions').appendChild(b);});
  el('dialog').showModal();el('dialog-actions').querySelector('button').focus();
}
function closeDialog(){el('dialog').close();var back=dialogReturnAction;dialogReturnAction=null;if(back){back();return;}setMode('play');save();}
function journal(){
  var f=S.flags,steps=[[f.journal,'营地读日志，带上提灯'],[f.gate,'圆形遗迹解封，进入西北洞口'],[f.water,'碧潭水闸改道，露出道路'],[f.mine,'矿车配重，恢复机括'],[f.light,'三棱镜引光，恢复晶光'],[f.heart,'在中央圣所唤醒海眼'],[f.beacon,'校准主灯塔，照向西南航道'],[f.won,'回码头登船离岛']];
  dialog('守灯手记 · 让岛屿重新拥有归途','<p>暴潮不是普通风浪。地下的镇潮装置“海眼”失去了三路供能；主灯塔也随之熄灭。你要让水路、机括和晶光重新汇入中央圣所，再去灯塔为接应船照亮航道。</p><ol>'+steps.map(function(s){return '<li style="margin:10px 0;color:'+(s[0]?'#c3ce9b':'#b6c8ce')+'">'+(s[0]?'已完成 · ':'待完成 · ')+s[1]+'</li>';}).join('')+'</ol><p class="clue">'+objective(S).title+'<br>'+objective(S).detail+'</p><p class="muted">支线：汐溪遗迹提供水闸线索；龙骨岗解释海眼的来历；下层秘窟藏着返回地下营地的暗流通道。</p>');
}
function pause(){dialog('在潮声里稍作停留','<p>进度已保存。'+objective(S).detail+'</p>',[{label:'继续探索',action:closeDialog},{label:'查看守灯手记',action:journal},{label:'回到本区域安全营地',action:function(){recoverAdventure(S);closeDialog();yaw=0;snapCamera();notice('已回到安全营地。所有机关、支线和发现都保留。');}},{label:'重新开始',action:requestRestart}],'探索暂停');}
function openingLog(){
  dialog('留给学徒的信','<p>“昨夜，地下三路供能同时中断。海眼不再镇潮，灯塔也熄灭了。接应船被困在暗礁外，我们必须为它找回航道。”</p><p class="clue">先去岛屿东北的圆形遗迹。<br>石环的刻文是：“<strong>浪迎海，月照心。</strong>”<br>解开它，西北洞口的封门就会升起。</p><p>带上提灯。你的目标是<strong>恢复地下海眼 → 点亮主灯塔 → 回码头登船离岛</strong>。</p>',[{label:'带上提灯，前往圆形遗迹',action:function(){readLog(S);S.pin=null;closeDialog();chime();notice('提灯已经带上。按 G 可沿真实石路前往遗迹；也可用 WASD 自己探索。');}}]);
}
function caveBrief(){
  var buttons=[];
  if(!S.flags.caveBrief)buttons.push({label:'记下三路供能，先去碧潭水闸',action:function(){readCaveBrief(S);S.pin=null;closeDialog();notice('先修水闸，露出道路。之后矿场和晶庭可以自由选择先后。');}});
  else buttons.push({label:'收好记录，返回探索',action:closeDialog});
  buttons.push({label:'从营地洞道返回西北洞口',action:function(){el('dialog').close();transition(function(){leaveCave(S,'cave_camp');});}});
  if(S.flags.shortcut)buttons.push({label:'穿过暗流洞道，前往下层秘窟',action:function(){el('dialog').close();transition(function(){useSecret(S,false);});}});
  dialog('地下营地 · 三条熄灭的光路','<p>洞群围绕中央圣所展开。守灯人在图上画了三条供能线路：</p><p class="clue"><strong>碧潭水闸</strong>：让水回到圣所，露出石桥与下层阶道。<br><strong>废弃矿场</strong>：用矿车配重带动绞盘，恢复机括。<br><strong>紫晶花园</strong>：让光连续经过三座棱镜，命中接收器。</p><p>三路汇合之后，中央的海眼才能重新稳定潮汐。它必须留在圣所，继续守住这座岛。</p><p class="muted">岔路上的汐溪湿壁、龙骨和秘窟提供线索、旧记录与回程捷径。</p>',buttons);
}
function optionalStory(id){
  optionalRecord(S,id);
  if(id==='green_pool')dialog('汐溪遗迹 · 潮水留下的刻痕','<p>提灯照亮湿壁，两条水槽的纹路从苔痕下显露出来。一条通向深渊，另一条则朝向中央圣所。</p><p class="clue">“先闭漏，后引流。”<br>先关闭溢流闸，再打开圣所导流闸。只打开导流、却任由水从缺口流走，水位不会稳定下降。</p><p>这条线索已经记入手记。它不占用背包，也不用带回任何无用的碎片。</p>');
  if(id==='bones')dialog('龙骨岗 · 守灯人的旧约','<p>巨大的遗骸环抱着一册考察记录。这里沉睡的海兽，比岛上的第一座灯塔还要古老。</p><p>“海眼从来不是宝藏。晶核必须留在圣所，水、机括与晶光共同让它稳定潮汐。我们修复的，是与海共处的旧约。”</p><p class="clue">另一页画着晶庭的光路：<br>第一镜折向南，第二镜折向东，第三镜折向北。<br>让光顺次经过三镜，才会唤醒接收器。</p><p class="muted">已发现支线记录。它会改变返航时的结语。</p>');
  if(id==='lower_pool')dialog('下层秘窟 · 暗流的另一端','<p>你沿潭边的汀步跨过蓝色水潭，在岩缝后发现一条低矮洞道。石壁上的旧营地标记，说明它通往地下营地。</p><p class="clue">暗流捷径已开放。以后可以在秘窟和地下营地之间往返，缩短回程。</p>',[{label:'穿过暗流洞道，返回地下营地',action:function(){el('dialog').close();transition(function(){useSecret(S,true);});}},{label:'留在秘窟继续探索',action:closeDialog}]);
  save();
}
function inspectHeart(){
  var f=S.flags,ready=f.water&&f.mine&&f.light;
  dialog('中央潮汐圣所 · 镇潮之心','<p>三道同心环围绕海眼。环上的刻痕分别连接水闸、矿场与晶庭。</p><p class="clue">水路：'+(f.water?'已恢复':'尚未恢复 · 前往碧潭水闸')+'<br>机括：'+(f.mine?'已恢复':'尚未恢复 · 前往废弃矿场')+'<br>晶光：'+(f.light?'已恢复':'尚未恢复 · 前往紫晶花园')+'</p><p>'+(f.heart?'海眼正在稳定地呼吸。岛上的异常潮流已经减弱。':ready?'三路供能已经汇合，可以启动海眼。':'未修好的线路仍然暗着。先去对应区域，不需要在这里猜密码。')+'</p>',ready&&!f.heart?[{label:'汇合三路供能，唤醒海眼',action:function(){awakenHeart(S);S.pin=null;closeDialog();chime();notice('海眼已唤醒！前往矿场提升井，经东侧捷径返回地表。');}}]:[{label:'返回探索',action:closeDialog}]);
}
function interaction(){
  var f=S.flags;
  if(S.layer==='island'){
    if(nearNode(S,'camp'))return {label:'阅读守灯日志与提灯',act:openingLog};
    if(nearNode(S,'ruins'))return {label:f.gate?'查看已对齐的潮纹石环':'转动圆形遗迹的潮纹石环',act:function(){if(!f.journal){notice('营地帐篷旁留着守灯日志。先带上提灯，再来观察刻文。');return;}openPuzzle('rings');}};
    if(nearNode(S,'nw_entrance'))return {label:f.gate?'穿过西北洞口，进入地下营地':'封门紧闭 · 先去圆形遗迹',act:function(){if(!f.gate){notice('封门的潮纹与东北圆形遗迹相连。');return;}transition(function(){enterCave(S,'nw_entrance');});}};
    if(nearEastCave(S))return {label:f.mine?'从临海矿道乘提升井进入地下矿场':'东侧洞口尚未贯通 · 先从西北洞口进入',act:function(){if(!f.mine){notice('洞内提升井由地下矿场的机括驱动。先从西北洞口进入，修复矿场后即可贯通这条临海捷径。');return;}transition(function(){enterCave(S,'east_entrance');});}};
    if(nearNode(S,'lighthouse',3.3))return {label:f.beacon?'看海灯照向返航航道':'校准主灯塔的聚光镜',act:function(){if(!f.heart){notice('灯塔尚无供能。先在地下恢复三路供能、唤醒海眼。');return;}openPuzzle('beacon');}};
    if(nearNode(S,'dock',3))return {label:f.beacon&&!f.won?'登上接应船，离开海眼岛':'查看码头的接应船',act:function(){if(!f.beacon){dialog('被潮水困住的接应船','<p>船停在码头，船长指向远处熄灭的灯塔。</p><p class="clue">“先让海眼稳定潮汐，再点亮灯塔。光照到西南航道，我才能带你安全离岛。”</p>');return;}if(f.won){notice('归途已经被照亮。你可以继续自由探索。');return;}boardBoat(S);save();showEnding();}};
    if(nearNode(S,'lookout',3.2))return {label:'从西岸眺望灯塔和码头',act:function(){dialog('西岸眺望台','<p>从这里能同时看见高处的主灯塔和西南岸的码头。海上的灯号，隔着暗礁遥相呼应。</p><p class="clue">灯塔的聚光镜要对准西南，接应船才会看见返航信号。</p>');}};
  }else{
    if(nearNode(S,'cave_camp'))return {label:f.caveBrief?'地下营地 · 记录、洞道与捷径':'阅读地下营地的供能记录',act:caveBrief};
    if(nearNode(S,'water'))return {label:f.water?'查看已恢复的碧潭水闸':'操作碧潭水闸',act:function(){if(!f.caveBrief){notice('先读地下营地的供能记录，了解两条水槽的去向。');return;}openPuzzle('water');}};
    if(nearNode(S,'mine'))return {label:f.mine?'查看已恢复的矿场机括':'操作矿车装载与道岔',act:function(){if(!f.water){notice('先修复碧潭水闸，露出通往矿场的安全道路。');return;}openPuzzle('mine');}};
    if(nearNode(S,'crystal',3.3))return {label:f.light?'查看已经连通的晶光':'旋转三棱镜，连接晶光',act:function(){if(!f.water){notice('先恢复碧潭水路，安全通过上层石桥。');return;}openPuzzle('crystal');}};
    if(nearNode(S,'sanctuary',3.2))return {label:f.heart?'查看已经苏醒的海眼':'检查圣所的三路供能',act:inspectHeart};
    if(nearNode(S,'mine_lift',3))return {label:f.mine?'乘提升井返回东岸临海洞口':'提升井缺少机括动力',act:function(){if(!f.mine){notice('先让装有三份配重的矿车进入绞盘轨道。');return;}transition(function(){leaveCave(S,'mine_lift');});}};
    for(var id of ['green_pool','bones','lower_pool'])if(nearNode(S,id,3.2))return {label:({green_pool:'用提灯照亮汐溪湿壁',bones:'阅读龙骨旁的守灯记录',lower_pool:'探索水潭后的暗流秘窟'})[id],act:function(key){return function(){optionalStory(key);};}(id)};
  }
  return null;
}
function use(){if(state!=='play')return;autoWalk=null;var i=interaction();if(i){if(S.pin&&nearNode(S,S.pin,3.3)){S.pin=null;routeKey='';}i.act();}else notice('靠近日志、机关或洞口，画面下方会出现 E 互动提示。');}
function puzzleButton(key,text,action,parent){var b=document.createElement('button');b.id='action-'+key;b.textContent=text;b.onclick=function(){action();renderPuzzle();save();tone(300,.1);};(parent||el('puzzle-actions')).appendChild(b);puzzleButtons[key]=b;return b;}
function openPuzzle(kind){
  puzzleKind=kind;setMode('puzzle');el('puzzle').hidden=false;el('puzzle-actions').replaceChildren();puzzleButtons={};
  var config={rings:['浪迎海，月照心','圆形遗迹 · 潮纹石环','外环会带动内环，内环可以单独调整。让刻文中的图案停在前方指针处。'],water:['让水回到圣所','碧潭水闸 · 两条水槽','观察水流去向。溢流口通向深渊，导流口通向中央圣所。'],mine:['配重梁上有三道刻痕','废弃矿场 · 矿车配重','装入恰好的配重，把道岔转向绞盘，再推动矿车。矿车会在场景中实际沿轨道运动。'],crystal:['让光连续经过三镜','紫晶花园 · 棱镜光路','光从左侧晶石射出。依次旋转Ⅰ、Ⅱ、Ⅲ号镜，让光绕过三次转折，进入后侧接收环。'],beacon:['码头在灯塔的西南方','主灯塔 · 航道聚光镜','转动聚光镜，让光束对准接应船所在的西南航道，然后开启海灯。']}[kind];
  el('puzzle-eyebrow').textContent=config[0];el('puzzle-title').textContent=config[1];el('puzzle-clue').textContent=config[2];
  if(kind==='rings'){puzzleButton('ring0','转动外环',function(){turnRing(S,0);});puzzleButton('ring1','转动内环',function(){turnRing(S,1);});puzzleButton('ringhint','查看刻文提示',function(){notice('外环对准海浪，内环对准月牙。外环会同时带动内环。');});}
  if(kind==='water'){puzzleButton('leak','关闭溢流闸',function(){setWaterValve(S,'leak');});puzzleButton('channel','打开圣所导流闸',function(){setWaterValve(S,'channel');});}
  if(kind==='mine'){
    puzzleButton('load','装入一份矿石',function(){changeCargo(S,1);});puzzleButton('unload','卸下一份矿石',function(){changeCargo(S,-1);});puzzleButton('switch','切换道岔',function(){switchRail(S);});puzzleButton('push','推动矿车',function(){pushCart(S);});
  }
  if(kind==='crystal')for(var i=0;i<3;i++){
    var row=document.createElement('div');row.className='row';var span=document.createElement('span');span.textContent=['Ⅰ号镜','Ⅱ号镜','Ⅲ号镜'][i];row.appendChild(span);el('puzzle-actions').appendChild(row);
    (function(index){puzzleButton('mirror'+index,'转动'+['Ⅰ','Ⅱ','Ⅲ'][index]+'号镜',function(){rotatePrism(S,index,1);},row);})(i);
  }
  if(kind==='beacon'){puzzleButton('lens-left','向左转动聚光镜',function(){rotateLens(S,-1);});puzzleButton('lens-right','向右转动聚光镜',function(){rotateLens(S,1);});puzzleButton('beacon','对准航道，点亮海灯',function(){if(!lightBeacon(S))notice('光还没照向码头。聚光镜需要朝向西南。');});}
  renderPuzzle();
}
function renderPuzzle(){
  if(state!=='puzzle')return;var f=S.flags,v='',feedback='',done=false;
  if(puzzleKind==='rings'){
    var names=['海浪','太阳','月牙','星辰'];v='外环：'+names[S.rings[0]]+'　｜　内环：'+names[S.rings[1]];feedback=f.gate?'潮纹已经对齐。西北洞口的封门正在升起。':'外环带动内环，内环可以独立转动。';done=f.gate;
  }
  if(puzzleKind==='water'){
    v='溢流闸：'+(S.water.leakClosed?'已关闭':'仍在向深渊漏水')+'<br>圣所导流闸：'+(S.water.channelOpen?'已打开':'未打开')+'<br>退水进度：'+Math.round(S.water.progress*100)+'%';
    feedback=f.water?'水路已恢复。上层石桥与下层阶道已开放，圣所第一道环亮起。':!S.water.leakClosed&&S.water.channelOpen?'仍有水从溢流口逃走，水位无法稳定下降。':S.water.leakClosed&&S.water.channelOpen?'水正在改道，淹没的桥面逐渐露出。':'先闭溢流，再开引水。';done=f.water;
    puzzleButtons.leak.textContent=S.water.leakClosed?'重新打开溢流闸':'关闭溢流闸';puzzleButtons.channel.textContent=S.water.channelOpen?'关闭圣所导流闸':'打开圣所导流闸';
  }
  if(puzzleKind==='mine'){
    v='矿石配重：'+S.mine.load+' / 3 份<br>道岔朝向：'+(S.mine.branch?'绞盘配重台':'维修岔道')+'<br>矿车行程：'+Math.round(S.mine.progress*100)+'%';
    feedback=S.mine.result||'先装载，再转道岔，最后推车。错误路线会退回，不会消耗矿石。';done=f.mine;
  }
  if(puzzleKind==='crystal'){
    var trace=prismTrace(S.prisms);v='镜面角度：'+S.prisms.map(function(n){return n*45+'°';}).join(' · ')+'<br>光已顺次经过 '+trace.visits.length+' 座镜面';
    feedback=f.light?'接收环已亮，晶光沿洞顶汇向中央圣所。':trace.visits.length?'观察当前光束的转向，把下一座镜面接入光路。':'先让左侧入射光折向南侧的Ⅱ号镜。';done=f.light;
  }
  if(puzzleKind==='beacon'){
    v='聚光镜朝向：'+['南','东南','东','东北','北','西北','西','西南'][S.lens]+'<br>海眼供能：已连接';feedback=f.beacon?'海灯已经照亮西南航道。接应船亮了三次船灯，回码头就能登船。':S.lens===7?'方向已对准接应船，可以开启海灯。':'观察地图：码头在灯塔西南方向。';done=f.beacon;
  }
  el('puzzle-values').innerHTML=v;el('puzzle-feedback').textContent=feedback;
  Object.keys(puzzleButtons).forEach(function(k){puzzleButtons[k].disabled=done||(puzzleKind==='mine'&&S.mine.moving);});
}
function closePuzzle(){el('puzzle').hidden=true;puzzleKind=null;setMode('play');snapCamera();save();}
function mapNodeList(layer){return Object.keys(NODES).filter(function(id){return NODES[id].layer===layer&&NODES[id].poi;});}
function openMap(layer){
  if(!ready)return;returnMode=['preview','title','overview'].includes(state)?state:'play';mapLayer=layer||currentLayer();setMode('map');el('map-panel').hidden=false;renderDestinations();drawFullMap();
}
function closeMap(){el('map-panel').hidden=true;setMode(returnMode==='title'?'title':returnMode==='preview'?'preview':returnMode==='overview'?'overview':'play');if(state==='play')snapCamera();}
function renderDestinations(){
  el('map-title').textContent=mapLayer==='cave'?'地下原图 · 水闸、晶庭、矿场与圣所':'海岛原图 · 实际通行路线';el('map-description').textContent=mapLayer==='cave'?'水闸控制水位，矿场与晶庭恢复供能，圣所唤醒海眼。西南是龙骨，东南是秘窟。地图保留原图，叠加游戏里实际可走的小路。':'从左下码头出发，经营地、木桥探索遗迹，最终前往东北灯塔。东侧洞口在东岸沙滩与崖壁之间，从灯塔山道沿下坡小径抵达；修复地下矿场后贯通。浅色线是实际可走路线。';
  el('destinations').replaceChildren();mapNodeList(mapLayer).forEach(function(id){var b=document.createElement('button');b.textContent=NODES[id].name+(S.discovered.indexOf(id)>=0?' · 已发现':'');b.setAttribute('aria-label','标记目的地：'+NODES[id].name);if(S.pin===id)b.classList.add('selected');
    b.onclick=function(){
      if(['title','preview'].includes(returnMode)){viewLayer=mapLayer;notice('正在查看 '+NODES[id].name+' 所在的全图。正式探索时可沿石路前往。');}
      else if(mapLayer!==S.layer){notice('这个目的地在另一层。先从洞口或提升井进入对应区域。');}
      else{S.pin=id;if(returnMode==='overview'){returnMode='play';el('view-tools').hidden=true;}notice('已标记 '+NODES[id].name+'。按 G 沿路前往，或用 WASD 自己走。');}
      closeMap();routeKey='';
    };el('destinations').appendChild(b);});
}
function drawMap(canvas,layer,full){
  var ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;ctx.clearRect(0,0,w,h);ctx.fillStyle='#132b37';ctx.fillRect(0,0,w,h);
  var image=referenceImages[layer];if(image&&image.complete&&image.naturalWidth){ctx.drawImage(image,0,0,w,h);ctx.fillStyle=full?'rgba(6,19,29,.10)':'rgba(6,19,29,.30)';ctx.fillRect(0,0,w,h);}
  function pos(p){return [(p.x/LEVEL.width+.5)*w,(p.z/LEVEL.depth+.5)*h];}
  function path(points){ctx.beginPath();points.forEach(function(p,i){var a=pos(p);if(i)ctx.lineTo(a[0],a[1]);else ctx.moveTo(a[0],a[1]);});}
  ctx.lineCap='round';ctx.lineJoin='round';
  ROADS.filter(function(r){return r.layer===layer;}).forEach(function(r){var open=roadOpen(S,r);path(r.samples);ctx.setLineDash(open?[]:[full?12:4,full?9:3]);ctx.lineWidth=full?8:4;ctx.strokeStyle='rgba(7,27,33,.65)';ctx.stroke();ctx.lineWidth=full?4.5:2;ctx.strokeStyle=open?'rgba(255,248,222,.92)':'#66d7eb';ctx.stroke();});ctx.setLineDash([]);
  var nav=(state==='play'||state==='map'&&returnMode==='play')?navigationRoute(S,S.pin&&NODES[S.pin].layer===S.layer?S.pin:objective(S).id):null;
  if(nav&&layer===S.layer){path(nav);ctx.lineWidth=full?10:5;ctx.strokeStyle='rgba(66,43,15,.82)';ctx.stroke();ctx.lineWidth=full?5.5:3;ctx.strokeStyle='#ffd773';ctx.stroke();}
  var labels=[];
  mapNodeList(layer).forEach(function(id){
    var n=NODES[id],a=pos(n),selected=S.pin===id;ctx.beginPath();ctx.arc(a[0],a[1],full?8:3,0,Math.PI*2);ctx.fillStyle=selected?'#ffd773':'#c4ebeb';ctx.fill();ctx.lineWidth=full?3:1;ctx.strokeStyle='#102f3c';ctx.stroke();
    if(full){
      var text=LEVEL.map_labels&&LEVEL.map_labels[id]||n.name;ctx.font='600 25px "PingFang SC",sans-serif';var mw=ctx.measureText(text).width+24,bh=40,x=clamp(a[0]+15,10,w-mw-10),y=clamp(a[1]-22,10,h-bh-10);
      for(var attempt=0;attempt<5&&labels.some(function(b){return x<b.x+b.w+6&&x+mw>b.x-6&&y<b.y+b.h+6&&y+bh>b.y-6;});attempt++)y=clamp(y+45,10,h-bh-10);
      labels.push({x:x,y:y,w:mw,h:bh});ctx.fillStyle='rgba(8,29,37,.91)';ctx.fillRect(x,y,mw,bh);ctx.strokeStyle=selected?'#ffd773':'rgba(201,230,217,.58)';ctx.lineWidth=1.5;ctx.strokeRect(x,y,mw,bh);ctx.fillStyle='#fff2ce';ctx.fillText(text,x+12,y+28);
    }
  });
  if(S.layer===layer){var a=pos(S);ctx.fillStyle='#fff7de';ctx.strokeStyle='#123649';ctx.lineWidth=full?4:2;ctx.save();ctx.translate(a[0],a[1]);ctx.rotate(-yaw);var size=full?17:7;ctx.beginPath();ctx.moveTo(0,-size);ctx.lineTo(-size*.6,size*.7);ctx.lineTo(size*.6,size*.7);ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();}
}
function drawFullMap(){drawMap(el('fullmap'),mapLayer,true);}
function drawMini(){if(!ready)return;drawMap(el('minimap'),S.layer,false);el('mini-caption').textContent=S.layer==='cave'?'地下原图 · 实际路线':'海岛原图 · 实际路线';}
function guide(){
  if(state!=='play')return;
  if(autoWalk){autoWalk=null;notice('已停止沿路行走。');return;}
  var target=S.pin&&NODES[S.pin].layer===S.layer?S.pin:objective(S).id;
  if(!NODES[target]||NODES[target].layer!==S.layer){notice('目标在另一层。先从洞口或提升井切换区域。');return;}
  var route=navigationRoute(S,target);if(!route){notice(S.layer==='cave'&&!S.flags.water?'这条路仍被水淹。先恢复碧潭水闸。':'先走回附近的石路，再开启沿路指引。');return;}
  autoWalk={points:route,index:1,target:target,stuck:0};notice('沿石路前往 '+NODES[target].name+'。WASD 随时接管，G 停止。');routeKey='';
}
function stepAuto(dt){
  if(!autoWalk)return;
  while(autoWalk.index<autoWalk.points.length&&distance(S,autoWalk.points[autoWalk.index])<.27)autoWalk.index++;
  if(autoWalk.index>=autoWalk.points.length||distance(S,NODES[autoWalk.target])<1.15){var name=NODES[autoWalk.target].name;autoWalk=null;notice('已到 '+name+'，靠近后按 E 互动。');return;}
  var p=autoWalk.points[autoWalk.index],d=distance(S,p);if(d<.01){autoWalk.index++;return;}
  var speedDt=Math.min(dt,d/3.6),moved=movePlayer(S,p.x-S.x,p.z-S.z,speedDt,true);
  autoWalk.stuck=moved?0:autoWalk.stuck+dt;
  if(autoWalk.stuck>.6){autoWalk=null;notice('前方暂时不能通行。可用 WASD 调整，或查看原图路线。');}
}
function regionName(){var r=roomAt(S.layer,S.x,S.z,true);if(r&&NODES[r.id])return NODES[r.id].name;var closest=closestRoad(S.layer,S.x,S.z);return closest?({wood:'溪上木桥',rope:'汐溪吊桥',bridge:'洞间石桥',stepping:'下层汀步石道'})[closest.road.kind]||(S.layer==='cave'?'洞间石路':'海岛山道'):(S.layer==='cave'?'地下群洞':'海眼岛');}
function refreshHUD(){
  var o=objective(S),f=S.flags,main=['title','preview','map','ending','fade'].includes(state),live=state==='play';
  el('toolbar').hidden=!ready||main||state==='puzzle';el('quest').hidden=main||state==='puzzle';el('power').hidden=main;el('mini').hidden=main||state==='puzzle';el('controls').hidden=main||state==='puzzle';el('touch').hidden=state!=='play'||innerWidth>760;el('scene-previews').hidden=state!=='preview';
  el('location').textContent=!el('title').hidden?'海眼岛 · 冒险启程':state==='preview'?(viewLayer==='cave'?(previewSpot?'地下场景 · '+NODES[previewSpot].name:'地下群洞 · 场景总览'):(previewSpot?'海岛场景 · '+NODES[previewSpot].name:'海眼岛 · 场景总览')):(S.layer==='cave'?'地下群洞 · ':'海眼岛 · ')+regionName();
  el('quest-title').textContent=o.title;el('quest-detail').textContent=o.detail;el('chapters').innerHTML=[0,1,2,3,4].map(function(n){return '<span class="'+(n<o.chapter?'done':n===o.chapter?'current':'')+'"></span>';}).join('');
  var target=S.pin&&NODES[S.pin].layer===S.layer?NODES[S.pin]:o.target,d=distance(S,target);el('quest-distance').textContent=f.won?'主线已完成，支线可继续探索':target.layer!==S.layer?'目标在'+(target.layer==='cave'?'地下':'海岛地表'):d<2.8?'已经靠近目标，按 E 互动':NODES[target.id].name+' · 约 '+Math.round(d)+' 米';
  el('clear-pin').hidden=!S.pin;el('pin-label').textContent=S.pin?'已标记：'+NODES[S.pin].name:'';el('guide').textContent=autoWalk?'停止沿路行走 · G':'沿指引走 · G';el('choice-buttons').hidden=!f.water||(f.mine&&f.light)||f.heart;el('choose-mine').disabled=f.mine;el('choose-crystal').disabled=f.light;
  el('power-values').innerHTML='<div class="'+(f.water?'water':'')+'"><b></b>水路 · '+(f.water?'已恢复':'待修复')+'</div><div class="'+(f.mine?'mine':'')+'"><b></b>机括 · '+(f.mine?'已恢复':'待修复')+'</div><div class="'+(f.light?'light':'')+'"><b></b>晶光 · '+(f.light?'已恢复':'待修复')+'</div>';
  el('explored').textContent='关键区域 '+LEVEL.cave_rooms.filter(function(id){return S.discovered.indexOf(id)>=0;}).length+' / '+LEVEL.cave_rooms.length+' · 支线 '+[f.green,f.bones,f.shortcut].filter(Boolean).length+' / 3';
  var i=live?interaction():null;el('interact').hidden=!i;if(i)el('interaction-label').textContent=i.label;
  var signature=['journal','gate','caveBrief','water','mine','light','heart','beacon','won'].map(function(k){return f[k]?1:0;}).join('');
  if(oldFlags&&signature!==oldFlags){
    var last=oldFlags;oldFlags=signature;S.pin=null;routeKey='';save();
    if(f.water&&last[3]==='0'){chime();notice('水路恢复！石桥和下层阶道露出，圣所第一道环亮起。矿场、晶庭顺序自选。');}
    else if(f.mine&&last[4]==='0'){chime();notice('机括恢复！矿场提升井已打开，圣所第二道环亮起。');}
    else if(f.light&&last[5]==='0'){chime();notice('晶光接通！圣所第三道环亮起，三路汇合后去中央启动海眼。');}
    else if(f.gate&&last[1]==='0'){chime();notice('西北洞口的封门已经打开。');}
    else if(f.beacon&&last[7]==='0'){chime();notice('海灯照亮了西南航道，回到码头登船离岛。');}
  }else oldFlags=signature;
  renderPuzzle();
}
function updateRoute(){
  if(!ready)return;var id=S.pin&&NODES[S.pin].layer===S.layer?S.pin:objective(S).id,key=S.layer+'|'+id+'|'+S.flags.water+'|'+Math.round(S.x/4)+','+Math.round(S.z/4);
  if(routeLine)routeLine.visible=state==='play';if(key===routeKey)return;routeKey=key;
  if(routeLine){routeLine.parent.remove(routeLine);routeLine.geometry.dispose();routeLine.material.dispose();routeLine=null;}
  var points=navigationRoute(S,id);if(!points||points.length<2)return;
  points=points.filter(function(p,i){return i===0||i%3===0||i===points.length-1;}).map(function(p){return new THREE.Vector3(p.x,(surfaceAt(S.layer,p.x,p.z,S,0)||p.y)+.075,p.z);});
  var g=new THREE.BufferGeometry().setFromPoints(points),m=new THREE.LineDashedMaterial({color:0xd9c18b,dashSize:.33,gapSize:.52,transparent:true,opacity:.42});routeLine=new THREE.Line(g,m);routeLine.computeLineDistances();WORLD.scenes[S.layer].add(routeLine);routeLine.visible=state==='play';
}
function animateKeeper(dt){
  if(!keeper)return;var previewing=['title','preview'].includes(state),p=previewing?NODES[previewSpot||(viewLayer==='cave'?'cave_camp':'camp')]:S,layer=previewing?viewLayer:S.layer,r=keeper.userData.keeper;
  updateKeeperLocomotion(keeper,dt,p,{playing:state==='play',animate:['play','preview','title'].includes(state),layer:layer});
  if(r.lamp)r.lamp.visible=previewing||S.flags.journal;
  var scene=WORLD.scenes[layer];if(keeper.parent!==scene)scene.add(keeper);var avatarY=previewing?(surfaceAt(layer,p.x,p.z,S,0)||p.y):p.y;keeper.position.set(p.x,avatarY,p.z);
  if(keeperShadow){if(keeperShadow.parent!==scene)scene.add(keeperShadow);keeperShadow.position.set(p.x,avatarY+.014,p.z);}
}
function showEnding(){
  setMode('ending');el('ending').hidden=false;el('ending-copy').innerHTML='海眼重新稳定了潮汐，灯塔照亮西南的航道。<br>接应船终于驶离暗礁，船上的人回望这座岛。<br>'+(S.flags.bones?'你记得龙骨岗的旧约：海眼不是宝藏，而是人与海之间的承诺。':'今晚，海眼岛重新有了守灯人。');
  el('ending-stats').textContent='关键区域 '+LEVEL.cave_rooms.filter(function(id){return S.discovered.includes(id);}).length+' / '+LEVEL.cave_rooms.length+' · 支线 '+[S.flags.green,S.flags.bones,S.flags.shortcut].filter(Boolean).length+' / 3 · 三路供能全部恢复';chime();save();
}
function focusCamera(dt){
  var overviewing=['title','preview','overview','map'].includes(state),layer=currentLayer(),target,position;
  if(overviewing){var view=environmentView(layer,previewSpot);target=view.target;var radius=view.radius*overviewZoom;position=view.position?view.target.clone().add(view.position.clone().sub(view.target).applyAxisAngle(new THREE.Vector3(0,1,0),overviewYaw).multiplyScalar(overviewZoom)):new THREE.Vector3(Math.sin(overviewYaw)*radius,view.height*overviewZoom,target.z+Math.cos(overviewYaw)*radius);}
  else if(state==='ending'){var n=NODES.dock;target=new THREE.Vector3(n.x-5,2,n.z+4);position=new THREE.Vector3(n.x+13,18,n.z+20);}
  else if(state==='puzzle'){
    var id=({rings:'ruins',water:'water',mine:'mine',crystal:'crystal',beacon:'lighthouse'})[puzzleKind],p=NODES[id];
    if(puzzleKind==='crystal'){p=WORLD.dynamic.crystalStage;target=new THREE.Vector3(p.x,p.y+1,p.z);position=new THREE.Vector3(p.x,p.y+12,p.z+15);}
    else if(puzzleKind==='mine'){target=new THREE.Vector3(p.x,p.y+1,p.z-3);position=new THREE.Vector3(p.x+1,p.y+11,p.z+11);}
    else if(puzzleKind==='rings'){p=worldPoint([.676,.29,4.1]);target=new THREE.Vector3(p.x,p.y+.8,p.z);position=new THREE.Vector3(p.x+4.8,p.y+7.5,p.z+8.5);}
    else if(puzzleKind==='beacon'){p=WORLD.dynamic.beacon.p;target=new THREE.Vector3(p.x,p.y+4.5,p.z);position=new THREE.Vector3(p.x+11,p.y+13,p.z+19);}
    else{target=new THREE.Vector3(p.x,p.y+1,p.z-3.5);position=new THREE.Vector3(p.x+2,p.y+11,p.z+12);}
  }else{target=new THREE.Vector3(S.x,S.y+1.0,S.z);position=new THREE.Vector3(S.x+Math.sin(yaw)*followDistance,S.y+8.6,S.z+Math.cos(yaw)*followDistance);}
  camPos.lerp(position,1-Math.exp(-5.8*dt));camLook.lerp(target,1-Math.exp(-6.5*dt));camera.position.copy(camPos);camera.lookAt(camLook);
  WORLD.labels.forEach(function(o){var distanceToCamera=o.position.distanceTo(camera.position);o.material.opacity=overviewing?(previewSpot?(o.userData.priority?0:(previewSpot==='crystal'?.9:0)):(o.userData.priority?.92:.0)):o.userData.priority?0:clamp((32-distanceToCamera)/10,0,1)*clamp((distanceToCamera-3)/3,0,1);});
}
function tick(now){
  requestAnimationFrame(tick);var dt=Math.min(.1,(now-(tick.last||now))/1000);tick.last=now;clock+=dt;
  if(!ready)return;
  if(!document.hidden&&(state==='play'||state==='puzzle')){
    var remaining=dt;
    while(remaining>.0001){var step=Math.min(.025,remaining);remaining-=step;
      if(state==='play'){
        if(autoWalk)stepAuto(step);
        else{var ix=(keys.d||keys.arrowright?1:0)-(keys.a||keys.arrowleft?1:0),iz=(keys.s||keys.arrowdown?1:0)-(keys.w||keys.arrowup?1:0);movePlayer(S,Math.cos(yaw)*ix+Math.sin(yaw)*iz,Math.cos(yaw)*iz-Math.sin(yaw)*ix,step,keys.shift);}
      }
      tickAdventure(S,step);
    }
  }
  updateWorld(S,dt,clock,state);animateKeeper(dt);focusCamera(dt);
  if(goalMarker){var goal=objective(S).target;goalMarker.visible=state==='play'&&goal.layer===S.layer&&!S.flags.won;var ground=surfaceAt(goal.layer,goal.x,goal.z,S,0);goalMarker.position.set(goal.x,(ground===null?goal.y:ground)+3+Math.sin(clock*2)*.15,goal.z);if(goalMarker.parent!==WORLD.scenes[goal.layer])WORLD.scenes[goal.layer].add(goalMarker);}
  renderer.render(WORLD.scenes[currentLayer()],camera);
  if(frame++%6===0){renderer.shadowMap.needsUpdate=true;refreshHUD();drawMini();updateRoute();}
  if(clock>noticeUntil)el('notice').classList.remove('show');
  if(!['title','preview','fade'].includes(state)&&clock-lastSave>4){lastSave=clock;save();}
}
function loadAssets(){
  var loader=new GLTFLoader(),ids=MODEL_IDS,count=0;
  Promise.all(ids.map(function(id){return loader.loadAsync('assets/models/'+id+'.glb').then(function(gltf){count++;el('load-state').textContent='正在组装海岸、洞室与守灯学徒… '+count+' / '+ids.length;return {id:id,gltf:gltf};});})).then(function(results){
    var keeperGltf;
    results.forEach(function(r){if(r.id==='keeper')keeperGltf=r.gltf;else registerAsset(r.id,r.gltf);});makeWorlds();
    keeper=makeKeeper(keeperGltf);WORLD.scenes.island.add(keeper);keeper.position.set(S.x,S.y,S.z);keeper.rotation.y=Math.PI;
    var c=document.createElement('canvas');c.width=c.height=64;var ctx=c.getContext('2d'),g=ctx.createRadialGradient(32,32,2,32,32,30);g.addColorStop(0,'rgba(0,0,0,.35)');g.addColorStop(1,'rgba(0,0,0,0)');ctx.fillStyle=g;ctx.fillRect(0,0,64,64);keeperShadow=mesh(WORLD.scenes.island,new THREE.PlaneGeometry(.9,.68),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c),transparent:true,depthWrite:false}));keeperShadow.rotation.x=-Math.PI/2;
    goalMarker=label(WORLD.scenes.island,'▼ 当前目标',{x:0,y:3,z:0},2.5);goalMarker.userData.priority=false;
    ready=true;['start','title-restart','title-cave','title-island'].forEach(function(id){el(id).disabled=false;});el('start').textContent=startLabel();el('load-state').textContent='Tripo 海岛素材 · 原图路线地图 · 地下四处主场景';renderer.shadowMap.needsUpdate=true;oldFlags='';refreshHUD();drawMini();
  }).catch(function(error){console.error('Full map failed to initialize',error);el('load-state').textContent='场景未能准备完成，请重新打开此文件。';el('start').textContent='重新加载';el('start').disabled=false;el('start').onclick=function(){location.reload();};});
}
document.querySelectorAll('[data-scene]').forEach(function(b){b.onclick=function(){previewScene(b.dataset.scene);};});
el('start').onclick=start;el('title-restart').onclick=requestRestart;el('pause-open').onclick=pause;el('title-cave').onclick=function(){preview('cave');};el('title-island').onclick=function(){preview('island');};el('overview').onclick=overview;el('view-close').onclick=closeView;
el('preview-island').onclick=function(){if(state==='overview')openMap('island');else preview('island');};el('preview-cave').onclick=function(){if(state==='overview')openMap('cave');else preview('cave');};
el('map-open').onclick=function(){openMap();};el('map-close').onclick=closeMap;el('map-island').onclick=function(){mapLayer='island';renderDestinations();drawFullMap();};el('map-cave').onclick=function(){mapLayer='cave';renderDestinations();drawFullMap();};
el('journal-open').onclick=journal;el('dialog-close').onclick=closeDialog;el('dialog').addEventListener('cancel',function(e){e.preventDefault();closeDialog();});el('puzzle-close').onclick=closePuzzle;el('interact').onclick=use;el('guide').onclick=guide;el('touch-use').onclick=use;
el('clear-pin').onclick=function(){S.pin=null;routeKey='';notice('已切回主线目标。按 G 沿石路前往。');};
el('choose-mine').onclick=function(){S.pin='mine';routeKey='';notice('已标记废弃矿场，按 G 沿石路前往。');};el('choose-crystal').onclick=function(){S.pin='crystal';routeKey='';notice('已标记紫晶花园，按 G 沿石路前往。');};
el('ending-explore').onclick=function(){el('ending').hidden=true;setMode('play');yaw=0;snapCamera();};
el('ending-restart').onclick=requestRestart;
addEventListener('keydown',function(e){
  var k=e.key.toLowerCase();if(e.repeat&&['e','g','m','j','escape','tab'].includes(k))return;
  if(state==='title'){if(k==='enter')start();return;}
  if(el('dialog').open){if(k==='escape'){e.preventDefault();closeDialog();}return;}
  if(state==='map'){if(k==='escape'||k==='m'){e.preventDefault();closeMap();}return;}
  if(state==='puzzle'){if(k==='escape'){e.preventDefault();closePuzzle();}return;}
  if(state==='preview'||state==='overview'){if(k==='escape'||k==='tab'){e.preventDefault();closeView();}else if(k==='m')openMap(currentLayer());return;}
  if(state!=='play')return;
  if(k==='escape'){e.preventDefault();pause();return;}if(k==='tab'){e.preventDefault();overview();return;}if(k==='m'){e.preventDefault();openMap();return;}if(k==='j'){e.preventDefault();journal();return;}if(k==='g'){e.preventDefault();guide();return;}if(k==='e'){e.preventDefault();use();return;}
  if(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright','shift'].includes(k)){e.preventDefault();if(k!=='shift')autoWalk=null;keys[k]=true;}
});
addEventListener('keyup',function(e){keys[e.key.toLowerCase()]=false;});addEventListener('blur',function(){keys={};drag=null;save();});addEventListener('pagehide',save);document.addEventListener('visibilitychange',function(){keys={};if(document.hidden)save();});
el('cv').addEventListener('pointerdown',function(e){if(['play','preview','overview'].includes(state)){drag={x:e.clientX};el('cv').setPointerCapture(e.pointerId);}});el('cv').addEventListener('pointerup',function(){drag=null;});el('cv').addEventListener('pointercancel',function(){drag=null;});el('cv').addEventListener('pointermove',function(e){if(!drag)return;var dx=e.clientX-drag.x;if(state==='play')yaw-=dx*.004;else{overviewYaw-=dx*.004;}drag.x=e.clientX;});
el('cv').addEventListener('wheel',function(e){if(state==='play'){e.preventDefault();followDistance=clamp(followDistance+e.deltaY*.008,6.5,16);}else if(['preview','overview'].includes(state)){e.preventDefault();overviewZoom=clamp(overviewZoom+e.deltaY*.001,.68,1.4);}},{passive:false});
document.querySelectorAll('[data-key]').forEach(function(b){b.addEventListener('pointerdown',function(e){e.preventDefault();autoWalk=null;keys[b.dataset.key]=true;b.setPointerCapture(e.pointerId);});['pointerup','pointercancel','lostpointercapture'].forEach(function(type){b.addEventListener(type,function(){keys[b.dataset.key]=false;});});});
addEventListener('resize',function(){renderer.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();});
requestAnimationFrame(tick);loadAssets();
