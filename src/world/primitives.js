import * as THREE from 'three';
import { MAXANISO } from '../core/renderer.js';

/* Reusable Tripo props and state-driven mechanisms. Environment assembly is in environment.js. */
var WORLD={scenes:{},library:{},labels:[],water:[],valves:[],rings:[],mirrors:[],beams:[],dynamic:{},instances:0};
var grayMaterial,grayDark,grayPale,woodGray;
function color(hex){return new THREE.Color(hex).convertSRGBToLinear();}
function mat(hex,extra){return new THREE.MeshStandardMaterial(Object.assign({color:color(hex),roughness:.9,metalness:0},extra||{}));}
function mesh(parent,g,m,x,y,z){if(m&&m.userData&&m.userData.worldTile)envUV(g,m.userData.worldTile);var o=new THREE.Mesh(g,m);o.position.set(x||0,y||0,z||0);o.receiveShadow=true;parent.add(o);return o;}
function box(parent,w,h,d,m,x,y,z){return mesh(parent,new THREE.BoxGeometry(w,h,d),m,x,y,z);}
function glow(parent,x,y,z,size,tint){
  if(!WORLD.glowTexture){var c=document.createElement('canvas');c.width=c.height=64;var ctx=c.getContext('2d'),g=ctx.createRadialGradient(32,32,1,32,32,30);g.addColorStop(0,'rgba(255,255,255,.9)');g.addColorStop(1,'rgba(255,255,255,0)');ctx.fillStyle=g;ctx.fillRect(0,0,64,64);WORLD.glowTexture=new THREE.CanvasTexture(c);}
  var o=new THREE.Sprite(new THREE.SpriteMaterial({map:WORLD.glowTexture,color:tint||0xffd18b,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,opacity:.38}));o.position.set(x,y,z);o.scale.set(size,size,1);parent.add(o);return o;
}
function label(parent,text,p,width,priority){
  var c=document.createElement('canvas');c.width=768;c.height=144;var ctx=c.getContext('2d');
  ctx.fillStyle='rgba(8,17,24,.78)';ctx.beginPath();ctx.roundRect(4,12,760,116,30);ctx.fill();ctx.strokeStyle='rgba(201,186,148,.45)';ctx.lineWidth=2;ctx.stroke();
  ctx.fillStyle='#eee3c9';ctx.font='500 54px "PingFang SC",sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,384,73,708);
  var t=new THREE.CanvasTexture(c);t.encoding=THREE.sRGBEncoding;
  var o=new THREE.Sprite(new THREE.SpriteMaterial({map:t,transparent:true,depthWrite:false}));o.position.set(p.x,p.y,p.z);o.scale.set(width||6,(width||6)*.1875,1);o.userData={labelWidth:width||6,priority:!!priority};parent.add(o);WORLD.labels.push(o);return o;
}
function tube(parent,a,b,radius,material){
  var av=new THREE.Vector3(a.x,a.y,a.z),bv=new THREE.Vector3(b.x,b.y,b.z),delta=bv.clone().sub(av);
  var o=mesh(parent,new THREE.CylinderGeometry(radius,radius,delta.length(),6,1),material);
  o.position.copy(av).add(bv).multiplyScalar(.5);o.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),delta.normalize());return o;
}
function line3(parent,points,hex,width){
  var curve=new THREE.CatmullRomCurve3(points.map(function(p){return new THREE.Vector3(p.x,p.y,p.z);}));
  return mesh(parent,new THREE.TubeGeometry(curve,Math.max(24,points.length*6),width||.045,5,false),new THREE.MeshBasicMaterial({color:hex,transparent:true,opacity:.72}));
}
function registerAsset(id,gltf){
  var root=gltf.scene;root.updateMatrixWorld(true);root.traverse(function(o){
    if(!o.isMesh)return;o.castShadow=true;o.receiveShadow=true;
    (Array.isArray(o.material)?o.material:[o.material]).forEach(function(m){if(m.map)m.map.anisotropy=Math.min(8,MAXANISO);m.roughness=Math.max(.65,m.roughness||0);m.metalness=Math.min(.22,m.metalness||0);});
  });WORLD.library[id]=root;
}
function asset(id,parent,p,scale,rotation,unique){
  var o=WORLD.library[id].clone(true);o.position.set(p.x,p.y,p.z);o.rotation.y=rotation||0;
  if(Array.isArray(scale))o.scale.set(scale[0],scale[1],scale[2]);else o.scale.setScalar(scale||1);
  if(unique)o.traverse(function(m){if(m.isMesh)m.material=Array.isArray(m.material)?m.material.map(function(x){return x.clone();}):m.material.clone();});
  parent.add(o);o.userData.asset=id;WORLD.instances++;return o;
}
function emission(root,hex,intensity){root.traverse(function(o){if(o.isMesh)(Array.isArray(o.material)?o.material:[o.material]).forEach(function(m){m.emissive=color(hex);m.emissiveMap=m.map;m.emissiveIntensity=intensity;});});}
function partFromEntrance(name,height){
  var source=WORLD.library.entrance,part=source.getObjectByName(name);if(!part)throw new Error('Missing '+name);
  source.updateMatrixWorld(true);var bounds=new THREE.Box3().setFromObject(part),center=bounds.getCenter(new THREE.Vector3()),scale=height/(bounds.max.y-bounds.min.y),group=new THREE.Group();
  part.traverse(function(o){if(!o.isMesh)return;var g=o.geometry.clone();g.applyMatrix4(o.matrixWorld);g.translate(-center.x,-bounds.min.y,-center.z);g.scale(scale,scale,scale);g.rotateY(Math.PI/2);var m=mesh(group,g,o.material);m.castShadow=true;});return group;
}
function shapeOf(polygon,holes){
  var shape=new THREE.Shape();polygon.forEach(function(p,i){if(i)shape.lineTo(p.x,-p.z);else shape.moveTo(p.x,-p.z);});shape.closePath();
  (holes||[]).forEach(function(h){var hole=new THREE.Path();for(var i=0;i<48;i++){var a=i/48*Math.PI*2,x=h.x+Math.cos(a)*h.rx,y=-h.z+Math.sin(a)*h.rz;if(i)hole.lineTo(x,y);else hole.moveTo(x,y);}hole.closePath();shape.holes.push(hole);});return shape;
}

function envUV(g,scale){
  var p=g.attributes.position,n=g.attributes.normal,uv=[];scale=scale||3;
  for(var i=0;i<p.count;i++){
    var x=p.getX(i),y=p.getY(i),z=p.getZ(i),ny=n?Math.abs(n.getY(i)):1,nz=n?Math.abs(n.getZ(i)):0;
    uv.push((ny>.5?x:nz>.5?x:z)/scale,(ny>.5?z:y)/scale);
  }
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));return g;
}

function setPalette(env){grayMaterial=env.rock;grayDark=env.dark;grayPale=env.slate;woodGray=env.wood;}

export { color, mat, mesh, box, glow, label, tube, line3, registerAsset, asset, emission, partFromEntrance, shapeOf, envUV, setPalette, WORLD, grayMaterial, grayDark, grayPale, woodGray };
