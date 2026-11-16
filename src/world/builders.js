import * as THREE from 'three';
import { color, mat, mesh, box, glow, label, tube, line3, asset, emission, partFromEntrance, setPalette, WORLD, grayMaterial, grayDark, grayPale, woodGray } from '../world/primitives.js';
import { initEnvironment, flushEnvironment, envCaveGround, envIslandGround, envFlood, envDressing, envIslandRoad, envIslandDock, envIslandWaterscape, ENV } from '../world/environment.js';
import { clamp, lerp, smoothstep, worldPoint, distance, prismTrace, NODES, RUINS_PLATFORM, EAST_CAVE, ROOMS, ROADS } from '../data/level.js';

function cavePlatforms(){envCaveGround();}
function islandTerrain(){envIslandGround();}
function roadMesh(road){
  if(road.layer==='island'){envIslandRoad(road);return;}
  var scene=WORLD.scenes[road.layer],positions=[],uv=[],indices=[],s=road.samples,w=road.width*.5;
  for(var i=0;i<s.length;i++){
    var before=s[Math.max(0,i-1)],after=s[Math.min(s.length-1,i+1)],dx=after.x-before.x,dz=after.z-before.z,n=Math.hypot(dx,dz)||1;
    positions.push(s[i].x-dz/n*w,s[i].y+.018,s[i].z+dx/n*w,s[i].x+dz/n*w,s[i].y+.018,s[i].z-dx/n*w);uv.push(0,s[i].along/3,road.width/3,s[i].along/3);
    if(i<s.length-1){var k=i*2;indices.push(k,k+2,k+1,k+1,k+2,k+3);}
  }
  var g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeVertexNormals();
  var m=road.kind==='wood'||road.kind==='rope'?woodGray:ENV.slate;
  if(road.kind!=='stepping')mesh(scene,g,m);
  if(road.kind==='stone'){
    var sides=[],depth=road.layer==='cave'?3.8:.32;
    for(var i=0;i<s.length-1;i++)for(var side=0;side<2;side++){
      var a=(i*2+side)*3,b=((i+1)*2+side)*3,ax=positions[a],ay=positions[a+1],az=positions[a+2],bx=positions[b],by=positions[b+1],bz=positions[b+2];
      sides.push(ax,ay,az,ax,ay-depth,az,bx,by,bz,bx,by,bz,ax,ay-depth,az,bx,by-depth,bz);
    }
    var edgeGeometry=new THREE.BufferGeometry();edgeGeometry.setAttribute('position',new THREE.Float32BufferAttribute(sides,3));edgeGeometry.computeVertexNormals();
    var edgeMaterial=grayDark.clone();edgeMaterial.side=THREE.DoubleSide;mesh(scene,edgeGeometry,edgeMaterial);
  }
  if(['wood','rope','bridge','stepping'].includes(road.kind)){
    var last=-100;
    s.forEach(function(p,i){
      if(p.along-last<(road.kind==='stepping'?.55:.7))return;last=p.along;
      var a=s[Math.max(0,i-1)],b=s[Math.min(s.length-1,i+1)],angle=Math.atan2(b.x-a.x,b.z-a.z);
      if(road.kind==='stepping'){var o=box(scene,road.width+.05,.20,.77,grayPale,p.x,p.y-.08,p.z);o.rotation.y=angle;}
      else{
        var plank=box(scene,road.width+.2,.16,.18,m,p.x,p.y-.065,p.z);plank.rotation.y=angle;
        if(i%5===0){[-1,1].forEach(function(side){var x=p.x+Math.cos(angle)*(w+.12)*side,z=p.z-Math.sin(angle)*(w+.12)*side;box(scene,.12,1.0,.12,grayDark,x,p.y+.45,z);});}
      }
    });
    if(road.kind==='bridge'){
      [-1,1].forEach(function(side){
        var points=s.filter(function(p,i){return i%3===0||i===s.length-1;}).map(function(p,i,a){var n=a[Math.min(a.length-1,i+1)],b=a[Math.max(0,i-1)],dx=n.x-b.x,dz=n.z-b.z,len=Math.hypot(dx,dz)||1;return {x:p.x-dz/len*w*side,y:p.y+.85,z:p.z+dx/len*w*side};});
        line3(scene,points,0x66503c,.065);
      });
    }
  }
  if(road.need){
    var mid=s[Math.floor(s.length*.5)],flood=envFlood(scene,road);flood.userData.gate=road.need;WORLD.water.push(flood);
    var sign=label(scene,'水位过高 · 修复碧潭水闸',{x:mid.x,y:mid.y+2.3,z:mid.z},4.8);WORLD.dynamic['gateLabel_'+road.id]=sign;
  }
}
function makeWater(parent,x,y,z,rx,rz){
  var m=mat(0x207f91,{transparent:true,opacity:.83,roughness:.28,metalness:.12,depthWrite:false,emissive:color(0x0c5969),emissiveIntensity:.25});
  m.onBeforeCompile=function(s){s.uniforms.tideTime=WORLD.timeUniform;
    s.vertexShader='uniform float tideTime;varying vec2 waterXZ;\n'+s.vertexShader;
    s.vertexShader=s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nwaterXZ=(modelMatrix*vec4(position,1.0)).xz; transformed.y+=sin(waterXZ.x*1.7+tideTime)*cos(waterXZ.y*1.3-tideTime*.7)*.012;');
    s.fragmentShader='uniform float tideTime;varying vec2 waterXZ;\n'+s.fragmentShader;
    s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\nfloat edge=1.0-smoothstep(.035,.11,abs(sin(waterXZ.x*2.2+cos(waterXZ.y*2.8+tideTime*.35))+cos(waterXZ.y*3.0+sin(waterXZ.x*1.7-tideTime*.25))));diffuseColor.rgb+=vec3(.06,.22,.24)*edge*.18;');
  };
  var g=new THREE.CircleGeometry(1,64);g.rotateX(-Math.PI/2);var o=mesh(parent,g,m,x,y,z);o.scale.set(rx,1,rz);o.receiveShadow=false;return o;
}
function lantern(parent,x,y,z,size){
  if(!WORLD.lanternTemplate){
    var source=WORLD.library.lantern,b=new THREE.Box3().setFromObject(source),c=b.getCenter(new THREE.Vector3()),f=.42/(b.max.y-b.min.y),template=new THREE.Group();
    source.traverse(function(o){if(!o.isMesh)return;var g=o.geometry.clone();g.applyMatrix4(o.matrixWorld);g.translate(-c.x,-b.min.y,-c.z);g.scale(f,f,f);mesh(template,g,o.material);});WORLD.lanternTemplate=template;
  }
  var o=WORLD.lanternTemplate.clone(true);o.position.set(x,y,z);o.scale.setScalar(size||1);parent.add(o);glow(parent,x,y+.20,z,.65*(size||1));return o;
}
function fireplace(scene,p){
  var g=new THREE.Group();g.position.set(p.x,p.y,p.z);scene.add(g);
  for(var i=0;i<9;i++){var a=i/9*Math.PI*2;mesh(g,new THREE.DodecahedronGeometry(.22,0),grayPale,Math.cos(a)*.58,.13,Math.sin(a)*.58);}
  var flame=mesh(g,new THREE.ConeGeometry(.35,.85,5),mat(0xffb759,{emissive:color(0xffa140),emissiveIntensity:1.3}),0,.52,0);glow(g,0,.5,0,1.7);
  var light=new THREE.PointLight(0xffc47f,2.0,10,1.4);light.position.y=1.2;g.add(light);return flame;
}
function placeCamp(layer,id){
  var scene=WORLD.scenes[layer],p=NODES[id],t=layer==='island'?worldPoint([.224,.604,1.1]):{x:p.x-2.8,z:p.z-2.2,y:p.y};
  asset('HY10_09',scene,t,1.55,.10);asset('HY10_10',scene,{x:p.x+.7,y:p.y,z:p.z-.8},1,0);
  if(layer==='cave')asset('HY10_09',scene,{x:p.x+3.4,y:p.y,z:p.z-2.9},1.1,-.15);
  var f=fireplace(scene,{x:p.x-1.5,y:p.y,z:p.z+1.4});WORLD.dynamic[layer+'Fire']=f;
  lantern(scene,p.x+1.0,p.y+.78,p.z-.8,1);label(scene,layer==='island'?'沙滩营地 · 守灯日志':'地下营地 · 三路供能记录',{x:p.x,y:p.y+3.6,z:p.z-2},6.5,true);
}
function buildGate(){
  var scene=WORLD.scenes.island,p=worldPoint([.346,.173,5.2]),frame=partFromEntrance('GateFrame',3.8),panel=partFromEntrance('GatePanel',3.0);
  frame.position.set(p.x,p.y,p.z);panel.position.set(p.x,p.y+.15,p.z+.02);
  panel.traverse(function(o){if(!o.isMesh)return;var mats=(Array.isArray(o.material)?o.material:[o.material]).map(function(m){var own=m.clone();own.clippingPlanes=[new THREE.Plane(new THREE.Vector3(0,-1,0),p.y+3.62)];own.clipShadows=true;return own;});o.material=Array.isArray(o.material)?mats:mats[0];});
  scene.add(frame);scene.add(panel);WORLD.dynamic.gate=panel;WORLD.dynamic.gateBaseY=panel.position.y;
  var shadow=mesh(scene,new THREE.PlaneGeometry(2.25,3.3),new THREE.MeshBasicMaterial({color:0x0b1520,side:THREE.DoubleSide}),p.x,p.y+1.65,p.z-.12);
  [-1,1].forEach(function(side){asset('HY10_13',scene,{x:p.x+side*3,y:p.y-.1,z:p.z-.4},[2.2,2.8,2.1],side*.3);});
  label(scene,'西北洞口',{x:p.x,y:p.y+4.7,z:p.z},5.3,true);
}
function buildEastCave(){
  var scene=WORLD.scenes.island,p=EAST_CAVE,root=new THREE.Group();root.name='East_Coastal_Cave';root.position.set(p.x,p.y,p.z);root.rotation.y=p.yaw;scene.add(root);
  // A genuinely open, recessed arch; the portal is not a picture on a rock face.
  var arch=new THREE.Shape();arch.moveTo(-2.05,-.12);arch.lineTo(-2.05,1.4);arch.bezierCurveTo(-2.05,4.05,2.05,4.05,2.05,1.4);arch.lineTo(2.05,-.12);arch.closePath();
  var opening=new THREE.Path();opening.moveTo(-1.3,.025);opening.lineTo(1.3,.025);opening.lineTo(1.3,1.25);opening.absarc(0,1.25,1.3,0,Math.PI,false);opening.lineTo(-1.3,.025);opening.closePath();arch.holes.push(opening);
  var rock=ENV.rock.clone();rock.side=THREE.DoubleSide;
  var shell=new THREE.ExtrudeGeometry(arch,{depth:3.2,bevelEnabled:false,curveSegments:20});shell.translate(0,0,-3.2);var walls=mesh(root,shell,rock);walls.name='East_Cave_Arched_Tunnel';walls.castShadow=true;
  var floor=box(root,2.6,.14,4.3,ENV.slate,0,-.07,-1.05);floor.name='East_Cave_Floor';
  var darkness=box(root,2.55,2.8,.12,mat(0x0a171b),0,1.35,-2.85);darkness.name='East_Cave_Recessed_Back';
  [[-2.15,-.10,-1.2,1.8,2.5,2.6],[2.15,-.10,-1.2,1.8,2.5,2.6],[0,2.65,-1.05,2.65,1.25,2.0],[.1,2.1,-3.2,3.4,2.85,2.6]].forEach(function(r,i){
    var o=asset('HY10_13',root,{x:r[0],y:r[1],z:r[2]},[r[3],r[4],r[5]],i*.28,true);o.traverse(function(m){if(m.isMesh)(Array.isArray(m.material)?m.material:[m.material]).forEach(function(a){a.color.multiply(color(0x8b9da5));});});
  });
  [[-2.5,2.1,-.8],[2.5,1.9,-.7],[-.8,4.1,-2.9],[1.6,3.4,-2.7]].forEach(function(r,i){asset('HY10_14',root,{x:r[0],y:r[1],z:r[2]},.7+i*.08,i);});
  var bars=new THREE.Group();root.add(bars);bars.name='East_Cave_Lift_Grille';
  for(var i=-2;i<=2;i++)box(bars,.055,2.3,.08,ENV.iron,i*.43,1.15,-2.25);
  box(bars,2.2,.08,.08,ENV.iron,0,1.3,-2.25);
  lantern(root,-1.46,.78,.28,.9);var lamp=new THREE.PointLight(0xffc279,.7,5.5,1.5);lamp.position.set(-1.3,1.2,.4);root.add(lamp);
  label(scene,'东侧洞口 · 临海矿道',{x:p.x,y:p.y+4.9,z:p.z},6.6,true);
  WORLD.dynamic.eastCave={root:root,grille:bars};
}
function glyph(index){
  var c=document.createElement('canvas');c.width=c.height=128;var x=c.getContext('2d');x.fillStyle=x.strokeStyle='#edd9a1';x.lineWidth=7;x.lineCap='round';
  if(index===0){for(var j=0;j<3;j++){x.beginPath();for(var i=0;i<40;i++){var px=20+i*2.2,py=35+j*25+Math.sin(i/39*Math.PI*2)*6;if(i)x.lineTo(px,py);else x.moveTo(px,py);}x.stroke();}}
  else if(index===1){x.beginPath();x.arc(64,64,24,0,Math.PI*2);x.fill();for(var j=0;j<8;j++){var a=j*Math.PI/4;x.beginPath();x.moveTo(64+Math.sin(a)*35,64+Math.cos(a)*35);x.lineTo(64+Math.sin(a)*48,64+Math.cos(a)*48);x.stroke();}}
  else if(index===2){x.beginPath();x.arc(59,64,37,-Math.PI*.65,Math.PI*.65);x.bezierCurveTo(46,91,35,62,47,39);x.bezierCurveTo(52,28,64,24,74,27);x.fill();}
  else{for(var i=0;i<10;i++){var a=i*Math.PI/5-Math.PI/2,r=i%2?19:45;if(i)x.lineTo(64+Math.cos(a)*r,64+Math.sin(a)*r);else x.moveTo(64+Math.cos(a)*r,64+Math.sin(a)*r);}x.closePath();x.fill();}
  var t=new THREE.CanvasTexture(c);t.encoding=THREE.sRGBEncoding;return t;
}
function buildRuins(){
  var scene=WORLD.scenes.island,p=RUINS_PLATFORM;
  var floor=mesh(scene,new THREE.CylinderGeometry(p.radius,6.1,.22,64),grayPale,p.x,p.y-.11,p.z);floor.name='Altar_Circular_Stone_Platform';
  asset('HY10_11',scene,p,1.3,0);
  var inset=mesh(scene,new THREE.CylinderGeometry(.52,.52,.055,48),grayPale,p.x,p.y+1.1425,p.z);inset.name='Altar_Central_Inset';
  for(var j=0;j<2;j++){
    var g=new THREE.Group();g.position.set(p.x,p.y+1.2+j*.015,p.z);scene.add(g);var scale=j?1.0:1.45,r=j?.59:.855;asset('HY10_12',g,{x:0,y:0,z:0},scale,0,true);
    for(var i=0;i<4;i++){var a=i*Math.PI/2,o=mesh(g,new THREE.PlaneGeometry(.18,.18),new THREE.MeshBasicMaterial({map:glyph(i),transparent:true,depthWrite:false,side:THREE.DoubleSide}),Math.sin(a)*r,.18,Math.cos(a)*r);o.rotation.x=-Math.PI/2;}
    WORLD.rings.push(g);
  }
  for(var i=0;i<7;i++){var a=i/7*Math.PI*2;asset('HY_C04',scene,{x:p.x+Math.cos(a)*5,y:p.y,z:p.z+Math.sin(a)*4.4},[.85,.65+(i%3)*.2,.85],a);}
  label(scene,'圆形遗迹 · 浪迎海，月照心',{x:p.x,y:p.y+4.2,z:p.z-2},7.0,true);
}
function buildLighthouse(){
  var scene=WORLD.scenes.island,p=worldPoint([.918,.123,6]);asset('HY10_08',scene,p,1,0);
  var bulb=mesh(scene,new THREE.SphereGeometry(.28,12,8),mat(0xbab5a2,{emissive:color(0xffd78a),emissiveIntensity:.12}),p.x,p.y+7.2,p.z);
  var beam=new THREE.Group();beam.rotation.order='YXZ';beam.position.set(p.x,p.y+7.2,p.z);scene.add(beam);
  var cone=mesh(beam,new THREE.ConeGeometry(8,100,20,1,true),new THREE.MeshBasicMaterial({color:0xffe3a6,transparent:true,opacity:.10,depthWrite:false,side:THREE.DoubleSide}),0,0,50);cone.rotation.x=-Math.PI/2;
  var line=box(beam,.055,.055,88,new THREE.MeshBasicMaterial({color:0xffd480,transparent:true,opacity:.4}),0,0,44);
  var light=new THREE.PointLight(0xffd38c,0,24,1.5);light.position.set(p.x,p.y+7.2,p.z);scene.add(light);
  WORLD.dynamic.beacon={bulb:bulb,beam:beam,light:light,glow:glow(scene,p.x,p.y+7.2,p.z,3.5),p:p};
  var n=NODES.lighthouse;asset('HY10_07',scene,{x:n.x+1.0,y:n.y,z:n.z-.3},.9,0);
  label(scene,'主灯塔 · 聚光镜台',{x:n.x,y:n.y+3,z:n.z},6,true);
}
function buildDock(){
  envIslandDock();
}
function buildWaterGates(){
  var scene=WORLD.scenes.cave,p=NODES.water;
  [-1,1].forEach(function(side){
    var root=new THREE.Group();root.position.set(p.x+side*2.2,p.y,p.z-1.0);scene.add(root);asset('HY10_01',root,{x:0,y:0,z:0},1,0);
    var plate=asset('HY10_02',root,{x:0,y:.15,z:0},1,0),wheel=asset('HY10_03',root,{x:0,y:1.5,z:.48},1,0);WORLD.valves.push({root:root,plate:plate,wheel:wheel});
  });
  label(scene,'碧潭水闸 · 先闭溢流，再开引水',{x:p.x,y:p.y+4,z:p.z-1.2},8,true);
  [[.399,.063],[.492,.085]].forEach(function(at,i){
    var p=worldPoint([at[0],at[1],3.4]);asset('HY_C03',scene,p,[1.6,1.25,1.2],i*.1);
    var a={x:p.x,y:p.y+4.1,z:p.z+1.7},b={x:p.x+.5,y:3,z:p.z+4.5};fall(scene,a,b,1.35);
  });
  var left=worldPoint([.306,.12,3.4]);asset('HY_C01',scene,left,[1.7,.9,1.0],.25);
}
function fall(parent,a,b,width){
  var g=new THREE.PlaneGeometry(width,distance({x:a.y,z:a.z},{x:b.y,z:b.z}),5,20),m=new THREE.MeshBasicMaterial({color:0x99e6ec,transparent:true,opacity:.48,depthWrite:false,side:THREE.DoubleSide});
  m.onBeforeCompile=function(s){s.uniforms.waterfallTime=WORLD.timeUniform;s.vertexShader='varying vec2 fallUV;\n'+s.vertexShader;s.vertexShader=s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nfallUV=uv;');s.fragmentShader='uniform float waterfallTime;varying vec2 fallUV;\n'+s.fragmentShader;s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.a*=sin(fallUV.x*3.14159)*(.4+.6*pow(sin(fallUV.x*35.0+fallUV.y*9.0-waterfallTime*7.0),2.0));');};
  var av=new THREE.Vector3(a.x,a.y,a.z),bv=new THREE.Vector3(b.x,b.y,b.z),v=bv.clone().sub(av),o=mesh(parent,g,m);o.position.copy(av).add(bv).multiplyScalar(.5);o.quaternion.setFromUnitVectors(new THREE.Vector3(0,-1,0),v.normalize());return o;
}
function buildSanctuary(){
  var scene=WORLD.scenes.cave,p=worldPoint([.5,.476,3.4]);
  for(var i=0;i<6;i++)mesh(scene,new THREE.CylinderGeometry(4.9-i*.25,5.02-i*.25,.14,40),grayPale,p.x,p.y+.07+i*.14,p.z);
  WORLD.dynamic.powerRings=[];
  [3.6,2.7,1.9].forEach(function(scale,i){var o=asset('HY10_12',scene,{x:p.x,y:p.y+.86+i*.01,z:p.z},[scale,.35,scale],0,true);WORLD.dynamic.powerRings.push(o);});
  asset('HY10_07',scene,{x:p.x,y:p.y+.84,z:p.z},1.2,0);
  var core=asset('HY10_06',scene,{x:p.x,y:p.y+2.05,z:p.z},2.0,0,true);emission(core,0xd9bb71,.15);WORLD.dynamic.heart=core;
  for(var i=0;i<8;i++){
    var a=i/8*Math.PI*2,x=p.x+Math.cos(a)*6.2,z=p.z+Math.sin(a)*5.5;
    asset('HY_C04',scene,{x:x,y:p.y,z:z},[1,.9+(i%3)*.25,1],a);lantern(scene,x,p.y+.04,z,.9);
  }
  var light=new THREE.PointLight(0xffc57c,1.2,24,1.1);light.position.set(p.x,p.y+3.2,p.z);scene.add(light);WORLD.dynamic.heartLight=light;
  var n=NODES.sanctuary;box(scene,1.2,.75,.75,grayPale,n.x+1.1,n.y+.8,n.z);
  label(scene,'中央潮汐圣所',{x:p.x,y:p.y+7.8,z:p.z},7.5,true);
}
function buildMine(){
  var scene=WORLD.scenes.cave,n=NODES.mine,g=new THREE.Group();g.position.set(n.x,n.y,n.z);scene.add(g);
  var routes=[[[ -4,-3],[-1,-3],[4,-2]], [[-4,-3],[-1,-3],[3,-6]]];
  routes.forEach(function(points){
    for(var i=0;i<points.length-1;i++){
      var a=points[i],b=points[i+1],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz),nx=-dz/len,nz=dx/len;
      [-1,1].forEach(function(side){tube(g,{x:a[0]+nx*.48*side,y:.14,z:a[1]+nz*.48*side},{x:b[0]+nx*.48*side,y:.14,z:b[1]+nz*.48*side},.06,grayDark);});
      for(var j=0;j<=len;j+=.65){var t=j/len,o=box(g,1.3,.13,.18,woodGray,lerp(a[0],b[0],t),.04,lerp(a[1],b[1],t));o.rotation.y=Math.atan2(dx,dz);}
    }
  });
  var cart=new THREE.Group();g.add(cart);asset('HY10_10',cart,{x:0,y:.44,z:0},[1.2,1.1,1.8],0);
  var wheels=[];[-1,1].forEach(function(x){[-1,1].forEach(function(z){var w=mesh(cart,new THREE.CylinderGeometry(.25,.25,.16,12),grayDark,x*.65,.28,z*.53);w.rotation.z=Math.PI/2;wheels.push(w);});});
  var ore=[];for(var i=0;i<5;i++)ore.push(mesh(cart,new THREE.DodecahedronGeometry(.24,0),grayPale,(i%2?-.23:.23),1.4+Math.floor(i/3)*.24,(i%3-1)*.35));
  var winch=mesh(g,new THREE.CylinderGeometry(.7,.7,.6,12),grayDark,3,.65,-6);var gear=mesh(g,new THREE.TorusGeometry(.8,.13,5,16),grayPale,3,1.4,-6);gear.rotation.x=Math.PI/2;
  asset('HY10_10',g,{x:-4.6,y:0,z:-5.3},1.1,0);
  [-1,1].forEach(function(side){box(g,.42,4.1,.42,grayDark,side*2.4,2,-8.5);});box(g,5.3,.45,.45,grayMaterial,0,4.15,-8.5);box(g,4.4,3.7,.20,mat(0x1f2931),0,1.8,-8.8);
  box(g,1.2,.8,.7,grayPale,1.0,.4,.2);WORLD.dynamic.mine={root:g,cart:cart,ore:ore,wheels:wheels,gear:gear,routes:routes};
  label(scene,'废弃矿场 · 矿车与配重台',{x:n.x,y:n.y+5.5,z:n.z-3},7.5,true);
  var lift=NODES.mine_lift;box(scene,3.4,.2,3.4,woodGray,lift.x,lift.y-.1,lift.z);[-1,1].forEach(function(side){box(scene,.35,5,.35,grayDark,lift.x+side*1.6,lift.y+2.4,lift.z);});
  label(scene,'提升井 · 通往地表东洞口',{x:lift.x,y:lift.y+5.8,z:lift.z},6.5,true);
}
function buildCrystalGarden(){
  var scene=WORLD.scenes.cave,stage=worldPoint([.80,.18,4.4]);WORLD.dynamic.crystalStage=stage;
  var crystals=[[7,-2,1.6],[5.9,-6,1.1],[1,-6.5,1.5],[-4.8,-5.4,.9],[-7,1,.8],[6.5,4.9,.9]];
  crystals.forEach(function(p,i){var o=asset('HY_C02',scene,{x:stage.x+p[0],y:stage.y,z:stage.z+p[1]},p[2],i*.8,true);emission(o,0x6039c7,.28);});
  [[-3,-1.8],[-3,2.4],[3,2.4]].forEach(function(p,i){
    var root=new THREE.Group();root.position.set(stage.x+p[0],stage.y,stage.z+p[1]);scene.add(root);
    mesh(root,new THREE.CylinderGeometry(.56,.65,.65,8),grayPale,0,.325,0);
    var mirror=mesh(root,new THREE.PlaneGeometry(1.6,1.25),mat(0x9bdee7,{metalness:.6,roughness:.25,transparent:true,opacity:.65,side:THREE.DoubleSide}),0,1.3,0);WORLD.mirrors.push(mirror);
    label(scene,['Ⅰ','Ⅱ','Ⅲ'][i],{x:root.position.x,y:stage.y+2.3,z:root.position.z},1.2);
  });
  var emitter=asset('HY10_06',scene,{x:stage.x-6.5,y:stage.y+.9,z:stage.z-1.8},1.0,0,true);emission(emitter,0xa47aeb,.8);
  var receiver=mesh(scene,new THREE.TorusGeometry(.6,.11,6,24),mat(0xa3abb0),stage.x+3,stage.y+1.3,stage.z-2.8);WORLD.dynamic.receiver=receiver;
  WORLD.dynamic.receiverGlow=glow(scene,receiver.position.x,receiver.position.y,receiver.position.z,2.1,0xcbb6ff);
  var n=NODES.crystal;box(scene,1.4,.8,.7,grayPale,n.x+1,n.y+.4,n.z-.25);
  label(scene,'紫晶花园 · 三棱镜光路',{x:stage.x,y:stage.y+6.5,z:stage.z-4.8},7.2,true);
  var light=new THREE.PointLight(0x9d75e7,2.7,20,1.4);light.position.set(stage.x+4,stage.y+4,stage.z-2);scene.add(light);
  [[.735,.095],[.90,.11]].forEach(function(at,i){var p=worldPoint([at[0],at[1],4.4]);asset('HY_C01',scene,p,[1.7,1.1,1],i*.4);});
}
function buildBones(){
  var scene=new THREE.Group(),n=NODES.bones;scene.position.set(n.x-1.5,n.y,n.z-1.1);scene.scale.setScalar(.52);WORLD.scenes.cave.add(scene);var base={x:-1.2,y:0,z:-.7},bone=ENV.bone,dark=mat(0x29353e);
  var path=[];for(var i=0;i<12;i++){var t=i/11;path.push({x:base.x+t*9,y:base.y+1.45+Math.sin(t*Math.PI)*.25,z:base.z+Math.sin(t*Math.PI*.7)*3.0});}
  path.forEach(function(p,i){
    mesh(scene,new THREE.SphereGeometry(.24,8,5),bone,p.x,p.y,p.z);
    if(i>1&&i<10){var rib=mesh(scene,new THREE.TorusGeometry(1.0+(i<5?i*.08:(10-i)*.09),.10,5,12,Math.PI*1.65),bone,p.x,p.y-.25,p.z);rib.rotation.y=Math.PI/2;rib.rotation.z=.2;}
  });
  for(var i=0;i<path.length-1;i++)tube(scene,path[i],path[i+1],.15,bone);
  var skull=new THREE.Group();skull.position.set(base.x-.9,base.y+1.45,base.z-.4);skull.rotation.y=-.35;scene.add(skull);
  var cranium=mesh(skull,new THREE.SphereGeometry(1,10,7),bone,0,.3,0);cranium.scale.set(1.5,.85,.83);
  var snout=box(skull,2.4,.6,1.1,bone,-1.4,-.1,0);snout.rotation.z=.12;
  box(skull,2.8,.25,1.0,bone,-1.1,-.72,.0);[-1,1].forEach(function(side){var eye=mesh(skull,new THREE.SphereGeometry(.32,10,7),dark,-.25,.52,side*.73);eye.scale.set(1,1,.25);for(var j=0;j<9;j++)mesh(skull,new THREE.ConeGeometry(.11,.42,5),bone,-2.4+j*.29,-.55,side*.48).rotation.z=Math.PI;});
  [[2.1,1.7],[5.7,2.8]].forEach(function(p){[-1,1].forEach(function(side){var a={x:base.x+p[0],y:base.y+1.3,z:base.z+p[1]},b={x:a.x+.8,y:base.y+.35,z:a.z+side*1.8};tube(scene,a,b,.18,bone);tube(scene,b,{x:b.x+1.0,y:base.y+.15,z:b.z+.5},.13,bone);});});
  scene=WORLD.scenes.cave;var n=NODES.bones;asset('HY10_10',scene,{x:n.x+1.2,y:n.y,z:n.z-.4},.8,0);lantern(scene,n.x+.7,n.y+.62,n.z-.4,.9);
  label(scene,'龙骨岗 · 守灯人的旧记录',{x:n.x,y:n.y+3.5,z:n.z-1},5.2,true);
}
function sidePools(){
  var scene=WORLD.scenes.cave,p=NODES.green_pool;box(scene,.35,2.0,2.2,grayPale,p.x+1.8,p.y+1,p.z-1.3);lantern(scene,p.x+1.1,p.y+.04,p.z-.5,.9);
  var blue=asset('HY_C02',scene,{x:p.x-1.3,y:p.y,z:p.z-1.3},.6,0,true);emission(blue,0x168fac,.40);
  label(scene,'汐溪遗迹 · 湿壁刻痕',{x:p.x,y:p.y+4.2,z:p.z},6.2,true);
  var l=NODES.lower_pool;asset('HY_C02',scene,{x:l.x-1.9,y:l.y,z:l.z+1.5},1.0,.8,true);asset('HY_C03',scene,{x:l.x-3.0,y:l.y,z:l.z-2.0},.8,.2);
  [-1,1].forEach(function(side){box(scene,.65,3.7,.8,grayDark,l.x+side*1.6,l.y+1.6,l.z-1.0);});box(scene,3.9,.8,.8,grayMaterial,l.x,l.y+3.8,l.z-1.0);box(scene,2.5,3.2,.2,mat(0x101b24),l.x,l.y+1.6,l.z-1.1);
  label(scene,'下层水潭 · 暗流秘窟',{x:l.x,y:l.y+4.8,z:l.z},7.0,true);
}
function powerLines(){
  var scene=WORLD.scenes.cave,end=worldPoint([.5,.476,6.5]);
  var paths=[[[.406,.277,3.7],[.428,.355,4.3],[.417,.41,4.4],[.47,.45,4.8]],[[.833,.492,4.2],[.72,.48,4.0],[.61,.444,4.2],[.55,.46,4.8]],[[.80,.18,6],[.72,.297,6],[.64,.36,6],[.55,.42,6]]];
  WORLD.dynamic.powerLines=paths.map(function(path,i){return line3(scene,path.map(worldPoint).concat([end]),[0x42cfe3,0xe0b76a,0xb593ff][i],.08);});
}
function makeWorlds(){
  WORLD.timeUniform={value:0};initEnvironment();setPalette(ENV);
  ['island','cave'].forEach(function(id){
    var cave=id==='cave',scene=new THREE.Scene();WORLD.scenes[id]=scene;scene.background=new THREE.Color(cave?0x07121e:0xa9ccd2);scene.fog=new THREE.Fog(cave?0x07121e:0xa9ccd2,cave?52:90,cave?125:180);
    scene.add(new THREE.HemisphereLight(cave?0xb8d3e3:0xe8f0ee,cave?0x28303a:0x747771,cave?.53:.62));scene.add(new THREE.AmbientLight(cave?0xc3c9cc:0xffe7c7,cave?.12:.10));
    var sun=new THREE.DirectionalLight(cave?0xbfd6e3:0xffe3b7,cave?.58:1.15);sun.position.set(-30,70,35);sun.target.position.set(0,0,0);scene.add(sun.target);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=-65;sun.shadow.camera.right=65;sun.shadow.camera.top=50;sun.shadow.camera.bottom=-50;sun.shadow.camera.far=150;sun.shadow.bias=-.0004;sun.shadow.normalBias=.04;scene.add(sun);
  });
  cavePlatforms();islandTerrain();ROADS.forEach(roadMesh);
  placeCamp('island','camp');placeCamp('cave','cave_camp');buildRuins();buildGate();buildEastCave();buildLighthouse();buildDock();envIslandWaterscape();buildWaterGates();buildSanctuary();buildMine();buildCrystalGarden();buildBones();sidePools();powerLines();envDressing();flushEnvironment();
  ROOMS.forEach(function(r){
    var n=NODES[r.id];if(!n)return;
    if(r.layer==='cave'&&!['cave_camp','sanctuary','mine','crystal','bones','water','green_pool','lower_pool'].includes(r.id))label(WORLD.scenes.cave,n.name,{x:n.x,y:n.y+3,z:n.z},5,true);
  });
}
function updatePrismBeams(s){
  var key=s.prisms.join(',');if(WORLD.dynamic.beamKey===key)return;WORLD.dynamic.beamKey=key;
  var scene=WORLD.scenes.cave,stage=WORLD.dynamic.crystalStage;
  WORLD.beams.forEach(function(o){scene.remove(o);o.geometry.dispose();o.material.dispose();});WORLD.beams=[];
  prismTrace(s.prisms).segments.forEach(function(seg){WORLD.beams.push(tube(scene,{x:stage.x+seg.a.x,y:stage.y+1.3,z:stage.z+seg.a.z},{x:stage.x+seg.b.x,y:stage.y+1.3,z:stage.z+seg.b.z},.035,new THREE.MeshBasicMaterial({color:0xcab7ff,transparent:true,opacity:.9})));});
}
function updateWorld(s,dt,time,uiState){
  WORLD.timeUniform.value=time;var d=WORLD.dynamic;ENV.player.value.set(s.x,s.y,s.z);ENV.fade.value=['play','puzzle'].includes(uiState)?1:0;
  WORLD.water.forEach(function(w){
    if(w.userData.gate){w.visible=!s.flags[w.userData.gate]&&['play','puzzle'].includes(uiState);}
    else if(w.userData.room==='water')w.position.y=lerp(w.userData.base-.35,w.userData.base-1.65,s.water.progress);
    else if(w.userData.room==='lower_pool')w.position.y=w.userData.base-.28;
  });
  Object.keys(d).forEach(function(k){if(k.indexOf('gateLabel_')===0)d[k].visible=!s.flags.water;});
  if(d.gate)d.gate.position.y=lerp(d.gate.position.y,d.gateBaseY+(s.flags.gate?3.2:0),1-Math.exp(-4*dt));
  if(d.eastCave)d.eastCave.grille.visible=!s.flags.mine;
  WORLD.rings.forEach(function(g,i){g.rotation.y=lerp(g.rotation.y,-s.rings[i]*Math.PI/2,1-Math.exp(-6*dt));});
  WORLD.valves.forEach(function(v,i){var closed=i===0?s.water.leakClosed:!s.water.channelOpen;v.plate.position.y=lerp(v.plate.position.y,closed?.15:1.42,1-Math.exp(-5*dt));v.wheel.rotation.z=lerp(v.wheel.rotation.z,(i===0?s.water.leakClosed:s.water.channelOpen)?Math.PI*1.4:0,1-Math.exp(-5*dt));});
  var mine=d.mine,points=mine.routes[s.mine.branch],progress=s.flags.mine?1:s.mine.progress,t=clamp(progress,0,1),seg=t<.45?0:1,u=t<.45?t/.45:(t-.45)/.55,a=points[seg],b=points[seg+1];
  mine.cart.position.set(lerp(a[0],b[0],u),0,lerp(a[1],b[1],u));mine.cart.rotation.y=Math.atan2(b[0]-a[0],b[1]-a[1]);mine.ore.forEach(function(o,i){o.visible=i<s.mine.load;});mine.wheels.forEach(function(w){w.rotation.x=-progress*30;});if(s.flags.mine)mine.gear.rotation.z+=dt*.6;
  WORLD.mirrors.forEach(function(m,i){m.rotation.y=Math.PI/2-s.prisms[i]*Math.PI/4;});updatePrismBeams(s);
  d.receiverGlow.visible=s.flags.light;
  if(d.receiver.userData.lit!==s.flags.light){d.receiver.material.color=color(s.flags.light?0xd7c2ff:0xa3abb0);d.receiver.material.emissive=color(s.flags.light?0x9e75df:0x000000);d.receiver.material.emissiveIntensity=s.flags.light?1.4:0;d.receiver.userData.lit=s.flags.light;}
  var flags=[s.flags.water,s.flags.mine,s.flags.light];d.powerLines.forEach(function(o,i){o.visible=flags[i];});
  d.powerRings.forEach(function(o,i){if(o.userData.lit!==flags[i]){emission(o,flags[i]?[0x239cb3,0xb17a32,0x8055bb][i]:0x000000,flags[i]?.45:0);o.userData.lit=flags[i];}});
  d.heart.rotation.y=time*.22;d.heart.position.y=3.4+2.05+Math.sin(time*1.7)*.12;d.heartLight.intensity=s.flags.heart?7.0:3.5;
  if(d.heart.userData.awake!==s.flags.heart){emission(d.heart,s.flags.heart?0xe8b954:0x4a8591,s.flags.heart?.85:.18);d.heart.userData.awake=s.flags.heart;}
  var beacon=d.beacon,dock=NODES.dock;beacon.beam.visible=s.flags.heart;
  // The SW setting aims at the actual pier, including its lower elevation.
  beacon.beam.rotation.y=(s.lens===7?Math.atan2(dock.x-beacon.p.x,dock.z-beacon.p.z):s.lens*Math.PI/4)+(s.flags.beacon?Math.sin(time*.18)*.025:0);
  beacon.beam.rotation.x=Math.atan2(beacon.p.y+7.2-(dock.y+1.2),distance(beacon.p,dock));
  beacon.bulb.material.emissiveIntensity=s.flags.beacon?1.7:.12;beacon.glow.visible=s.flags.beacon;beacon.light.intensity=s.flags.beacon?2.6:0;
  d.boat.root.position.y=d.boat.origin.y+Math.sin(time*1.2)*.04;d.boat.root.rotation.z=Math.sin(time*.8)*.025;
  if(d.moorings)d.moorings.visible=!s.flags.won;
  if(s.flags.won){d.boat.root.position.x=lerp(d.boat.root.position.x,d.boat.origin.x-8,1-Math.exp(-.2*dt));d.boat.root.position.z=lerp(d.boat.root.position.z,d.boat.origin.z+7,1-Math.exp(-.2*dt));}
  ['islandFire','caveFire'].forEach(function(k){if(d[k])d[k].scale.y=.9+Math.sin(time*8)*.08;});
}


export { cavePlatforms, islandTerrain, roadMesh, makeWater, lantern, fireplace, placeCamp, buildGate, buildEastCave, glyph, buildRuins, buildLighthouse, buildDock, buildWaterGates, fall, buildSanctuary, buildMine, buildCrystalGarden, buildBones, sidePools, powerLines, makeWorlds, updatePrismBeams, updateWorld };
