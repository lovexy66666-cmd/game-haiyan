import * as THREE from 'three';
import { MAXANISO } from '../core/renderer.js';
import { box, glow } from '../world/primitives.js';

function keeperJoint(model,name){
  var found=null;model.traverse(function(o){if(o.isBone&&o.name.replace(/[^a-z0-9]/gi,'').toLowerCase().endsWith(name.toLowerCase()))found=o;});return found;
}
function makeKeeper(gltf){
  var avatar=new THREE.Group(),facing=new THREE.Group(),model=gltf.scene;avatar.name='TripoKeeper';avatar.add(facing);facing.add(model);
  model.updateMatrixWorld(true);
  var box=new THREE.Box3().setFromObject(model),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
  var rootJoint=keeperJoint(model,'Hips');if(rootJoint){var hipCenter=rootJoint.getWorldPosition(new THREE.Vector3());center.x=hipCenter.x;center.z=hipCenter.z;}
  var scale=1.65/size.y;model.scale.multiplyScalar(scale);model.position.multiplyScalar(scale).sub(new THREE.Vector3(center.x,box.min.y,center.z).multiplyScalar(scale));
  model.updateMatrixWorld(true);
  var left=keeperJoint(model,'LeftShoulder'),right=keeperJoint(model,'RightShoulder');
  if(left&&right){
    var across=right.getWorldPosition(new THREE.Vector3()).sub(left.getWorldPosition(new THREE.Vector3())),front=new THREE.Vector3().crossVectors(new THREE.Vector3(0,1,0),across);front.y=0;
    if(front.lengthSq()>.00001)facing.rotation.y=-Math.atan2(front.x,front.z);
  }
  model.traverse(function(o){
    if(!o.isMesh)return;o.castShadow=true;o.receiveShadow=true;if(o.isSkinnedMesh)o.frustumCulled=false;
    (Array.isArray(o.material)?o.material:[o.material]).forEach(function(m){if(m.map)m.map.anisotropy=Math.min(8,MAXANISO);});
  });
  var idleClip=THREE.AnimationClip.findByName(gltf.animations,'Idle_Lantern'),walkClip=THREE.AnimationClip.findByName(gltf.animations,'Walk_Lantern'),jogClip=THREE.AnimationClip.findByName(gltf.animations,'Jog_Lantern');
  if(!idleClip||!walkClip||!jogClip)throw new Error('Tripo natural export must contain Idle_Lantern, Walk_Lantern and Jog_Lantern');
  var mixer=new THREE.AnimationMixer(model),idle=mixer.clipAction(idleClip),walk=mixer.clipAction(walkClip),jog=mixer.clipAction(jogClip);
  idle.play();walk.play();jog.play();idle.setEffectiveWeight(1);walk.setEffectiveWeight(0);jog.setEffectiveWeight(0);mixer.update(0);
  model.updateMatrixWorld(true);
  var rightHand=keeperJoint(model,'RightHand'),lamp=model.getObjectByName('Brass_Lantern');
  // Preserve the authored grip if Tripo's conversion flattens the rigid prop hierarchy.
  if(rightHand&&lamp&&!lamp.isSkinnedMesh){var p=lamp.parent,attached=false;while(p){if(p===rightHand)attached=true;p=p.parent;}if(!attached)rightHand.attach(lamp);}
  if(lamp){var halo=glow(lamp,0,.12,0,.3);halo.material.opacity=.25;var carry=new THREE.PointLight(0xffcb8b,.9,5.4,1.5);carry.position.set(0,.13,0);lamp.add(carry);}
  avatar.userData.keeper={model:model,facing:facing,mixer:mixer,idle:idle,walk:walk,jog:jog,blend:0,lastX:null,lastZ:null,speed:0,previewMode:null,rightHand:rightHand,lamp:lamp};
  initKeeperLocomotion(avatar);
  return avatar;
}

/* Play Tripo-authored, phase-aligned gaits from actual travelled distance. */
var KEEPER_LOCOMOTION_CONFIG={walkSpeed:1.6,jogSpeed:3.6,walkStride:1.68,jogStride:2.70,blendResponse:12.5,speedResponse:14,jogResponse:10,turnResponse:12};
function keeperMotionClamp(x,a,b){return Math.max(a,Math.min(b,x));}
function keeperMotionLerp(a,b,t){return a+(b-a)*t;}
function initKeeperLocomotion(avatar,config){
  var r=avatar.userData.keeper,c=Object.assign({},KEEPER_LOCOMOTION_CONFIG,config||{});
  if(!r.idle||!r.walk||!r.jog)throw new Error('Natural keeper requires Tripo Idle_Lantern, Walk_Lantern and Jog_Lantern');
  var walkDuration=r.walk.getClip().duration,jogDuration=r.jog.getClip().duration;
  r.walk.paused=true;r.jog.paused=true;
  r.motion={config:c,phase:0,lastX:null,lastZ:null,lastLayer:null,speed:0,blend:0,jogBlend:0,idleTime:0,
    walkDuration:walkDuration,jogDuration:jogDuration,
    walkStride:c.walkStride||c.walkSpeed*walkDuration,
    jogStride:c.jogStride||c.jogSpeed*jogDuration,
    equivalentWalkRate:0,equivalentJogRate:0,travelled:0,teleports:0};
  return r.motion;
}
function updateKeeperLocomotion(avatar,dt,p,options){
  var r=avatar.userData.keeper,m=r.motion||initKeeperLocomotion(avatar),c=m.config;
  options=options||{};dt=keeperMotionClamp(dt||0,0,.1);
  var first=m.lastX===null,dx=first?0:p.x-m.lastX,dz=first?0:p.z-m.lastZ,d=Math.hypot(dx,dz);
  var discontinuity=!first&&(m.lastLayer!==options.layer||d>1);
  m.lastX=p.x;m.lastZ=p.z;m.lastLayer=options.layer;
  if(discontinuity){m.phase=0;m.speed=0;m.blend=0;m.jogBlend=0;m.idleTime=0;m.teleports++;d=0;dx=dz=0;}
  var moving=!!options.playing&&dt>0&&d>.00001;
  if(options.animate===false){r.lastX=p.x;r.lastZ=p.z;return m;}
  var measured=moving?d/Math.max(dt,.0001):0;
  m.speed=keeperMotionLerp(m.speed,measured,1-Math.exp(-c.speedResponse*dt));
  m.blend=keeperMotionLerp(m.blend,moving?1:0,1-Math.exp(-c.blendResponse*dt));
  var jogTarget=keeperMotionClamp((m.speed-c.walkSpeed)/(c.jogSpeed-c.walkSpeed),0,1);
  m.jogBlend=keeperMotionLerp(m.jogBlend,jogTarget,1-Math.exp(-c.jogResponse*dt));
  var stride=keeperMotionLerp(m.walkStride,m.jogStride,m.jogBlend);
  m.equivalentWalkRate=moving?measured/stride*m.walkDuration:0;
  m.equivalentJogRate=moving?measured/stride*m.jogDuration:0;
  if(moving){
    m.phase=(m.phase+d/Math.max(.1,stride))%1;m.travelled+=d;m.idleTime=0;
    var desired=Math.atan2(dx,dz),delta=Math.atan2(Math.sin(desired-avatar.rotation.y),Math.cos(desired-avatar.rotation.y));
    avatar.rotation.y+=delta*(1-Math.exp(-c.turnResponse*dt));
  }else{
    m.idleTime+=dt;
    // Re-centre on the nearest contact only after locomotion has become invisible.
    if(m.blend<.002&&m.idleTime>.5){m.blend=0;m.speed=0;m.phase=(Math.round(m.phase*2)/2)%1;}
  }
  r.idle.setEffectiveWeight(1-m.blend);
  r.walk.setEffectiveWeight(m.blend*(1-m.jogBlend));
  r.jog.setEffectiveWeight(m.blend*m.jogBlend);
  // Both clips share contact phases; synchronise them instead of speeding one up 6.5x.
  r.walk.time=m.phase*m.walkDuration;r.jog.time=m.phase*m.jogDuration;
  r.mixer.update(dt);
  r.blend=m.blend;r.speed=m.speed;r.lastX=p.x;r.lastZ=p.z;
  return m;
}


export { keeperJoint, makeKeeper, keeperMotionClamp, keeperMotionLerp, initKeeperLocomotion, updateKeeperLocomotion, KEEPER_LOCOMOTION_CONFIG };
