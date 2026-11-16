import * as THREE from 'three';
import { MAXANISO } from '../core/renderer.js';
import { color, mat, mesh, label, tube, asset, shapeOf, envUV, WORLD } from '../world/primitives.js';
import { roadMesh, makeWater, lantern, fall } from '../world/builders.js';
import { clamp, lerp, smoothstep, worldPoint, distance, pointInPolygon, inHole, roomAt, closestSegment, eastCaveLocal, closestRoad, islandHeight, LEVEL, REUSE_MODULES, ISLAND_MODULES, NODES, ISLAND_POLYGON, RUINS_PLATFORM, ROOMS, ROADS, RIVER_POLYGON } from '../data/level.js';

/* Shared environment assembly from native Tripo modules. */
var ENV={batches:new Map(),player:{value:new THREE.Vector3()},fade:{value:0},counts:{},stoneMaps:[]};
function envTiled(material,tint,scale){
  var m=material.clone();m.color=color(tint||0xffffff);m.roughness=.93;m.metalness=.03;
  if(m.map){m.map=m.map.clone();m.map.wrapS=m.map.wrapT=THREE.RepeatWrapping;m.map.anisotropy=Math.min(8,MAXANISO);m.map.needsUpdate=true;}
  m.userData.worldTile=scale||3;return m;
}
function initEnvironment(){
  var slate,rock;WORLD.library.HY10_04.traverse(function(o){if(!o.isMesh)return;(Array.isArray(o.material)?o.material:[o.material]).forEach(function(m){if(m.name==='Worn_ancient_slate_blocks')slate=m;else if(m.name==='Cool_handpainted_broad_cut_rock')rock=m;});});
  if(!slate||!rock)throw new Error('Missing existing Tripo stone materials');
  ENV.slate=envTiled(slate,0xc1c5b4,3);ENV.rock=envTiled(rock,0xa0bbc0,4.5);ENV.dark=envTiled(rock,0x688792,4);
  ENV.wood=mat(0x76533c,{roughness:.96});ENV.iron=mat(0x3a5359,{metalness:.35});
  ENV.bone=mat(0xd3c5a2);ENV.caveFloor=envTiled(rock,0x829fa0,5);ENV.ruinFloor=envTiled(slate,0xa1b8b1,4);
}
function envFadeMaterial(source,layer,id){
  var m=source.clone();
  if(layer==='cave'&&id==='HY10_13')m.color.multiply(color(0x7a9da8));
  if(id==='HY10_14')m.color.multiplyScalar(.72);
  m.onBeforeCompile=function(s){
    s.uniforms.explorer=ENV.player;s.uniforms.environmentFade=ENV.fade;
    s.uniforms.tideTime=WORLD.timeUniform;
    if(id==='HY_I02'){s.vertexShader='uniform float tideTime;\n'+s.vertexShader;s.vertexShader=s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed.x+=sin(position.y*2.0+tideTime*1.25)*pow(clamp(position.y/4.5,0.0,1.0),3.0)*.055;');}
    s.vertexShader='varying vec3 environmentWorld;\n'+s.vertexShader;
    s.vertexShader=s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvec4 environmentPoint=vec4(transformed,1.0);\n#ifdef USE_INSTANCING\nenvironmentPoint=instanceMatrix*environmentPoint;\n#endif\nenvironmentWorld=(modelMatrix*environmentPoint).xyz;');
    s.fragmentShader='uniform float environmentFade;uniform vec3 explorer;varying vec3 environmentWorld;\n'+s.fragmentShader;
    s.fragmentShader=s.fragmentShader.replace('#include <dithering_fragment>','#include <dithering_fragment>\nvec2 viewing=cameraPosition.xz-explorer.xz;float viewingLength=length(viewing);viewing/=max(viewingLength,.001);vec2 relative=environmentWorld.xz-explorer.xz;float along=dot(relative,viewing);float across=abs(relative.x*viewing.y-relative.y*viewing.x);float closeFade=1.0-smoothstep(1.25,2.4,across);if(environmentFade>.5&&along>.5&&along<viewingLength&&environmentWorld.y>explorer.y+.55&&fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)<closeFade*.82)discard;');
  };
  m.customProgramCacheKey=function(){return 'environment-rock-fade-'+layer+'-'+id;};return m;
}
function envAsset(layer,id,p,scale,yaw,variant){
  // Keep random shoreline dressing out of the cave and its sandy landing.
  // The cave's own fitted rocks and roof plants are assembled independently.
  if(layer==='island'&&['HY10_13','HY10_14','HY_I02'].includes(id)){
    var altarPadding=id==='HY_I02'?2.2:id==='HY10_13'?.9:.7;
    if(distance(p,RUINS_PLATFORM)<RUINS_PLATFORM.radius+altarPadding)return;
    var coast=eastCaveLocal(p.x,p.z);
    if(Math.abs(coast.x)<4.3&&coast.z> -5.8&&coast.z<3.2)return;
  }
  var key=layer+'|'+id+(variant?'|'+variant:'');if(!ENV.batches.has(key))ENV.batches.set(key,{layer:layer,id:id,variant:variant||null,placements:[]});
  ENV.batches.get(key).placements.push({p:p,scale:scale||1,yaw:yaw||0});ENV.counts[id]=(ENV.counts[id]||0)+1;
}
function flushEnvironment(){
  ENV.batches.forEach(function(batch){
    var source=WORLD.library[batch.id];source.updateMatrixWorld(true);
    source.traverse(function(part){
      if(!part.isMesh)return;var materials=(Array.isArray(part.material)?part.material:[part.material]).map(function(m){var own=envFadeMaterial(m,batch.layer,batch.id);if(batch.variant==='lake-basalt')own.color.multiply(color(0x879ba8));return own;});
      var o=new THREE.InstancedMesh(part.geometry,Array.isArray(part.material)?materials:materials[0],batch.placements.length),dummy=new THREE.Object3D(),matrix=new THREE.Matrix4();
      batch.placements.forEach(function(item,i){dummy.position.set(item.p.x,item.p.y,item.p.z);dummy.rotation.set(0,item.yaw,0);if(Array.isArray(item.scale))dummy.scale.fromArray(item.scale);else dummy.scale.setScalar(item.scale);dummy.updateMatrix();matrix.multiplyMatrices(dummy.matrix,part.matrixWorld);o.setMatrixAt(i,matrix);});
      o.name='Reused_'+batch.layer+'_'+batch.id+(batch.variant?'_'+batch.variant:'');o.userData.environmentVariant=batch.variant;o.receiveShadow=true;o.castShadow=batch.id!=='HY10_14';o.frustumCulled=false;WORLD.scenes[batch.layer].add(o);
    });
  });
}
function envRoomGeometry(r){
  var g=new THREE.ExtrudeGeometry(shapeOf(r.polygon,r.holes),{depth:5.5,bevelEnabled:false,steps:1});g.rotateX(-Math.PI/2);g.translate(0,r.height-5.5,0);envUV(g,4.0);
  return mesh(WORLD.scenes.cave,g,[r.id==='sanctuary'?ENV.ruinFloor:ENV.caveFloor,ENV.dark]);
}
function envCaveGround(){
  var scene=WORLD.scenes.cave;
  ROOMS.filter(function(r){return r.layer==='cave';}).forEach(function(r){
    envRoomGeometry(r);
    r.holes.forEach(function(h){
      var g=new THREE.CircleGeometry(1,48);g.rotateX(-Math.PI/2);var bed=mesh(scene,g,ENV.dark,h.x,r.height-1.9,h.z);bed.scale.set(h.rx,1,h.rz);
      var water=makeWater(scene,h.x,r.height-.35,h.z,h.rx,h.rz);water.userData.room=r.id;water.userData.base=r.height;WORLD.water.push(water);
      for(var i=0;i<12;i++){var a=i/12*Math.PI*2;envAsset('cave','HY10_13',{x:h.x+Math.cos(a)*(h.rx+.12),y:r.height-.65,z:h.z+Math.sin(a)*(h.rz+.12)},[.8+i%2*.35,.55,.8],a);}
    });
  });
  var deep=makeWater(scene,0,-6,0,58,36);deep.material.opacity=.32;WORLD.water.push(deep);
}
function buildEnvironmentHeightCache(){
  var step=.25,nx=Math.round(LEVEL.width/step)+1,nz=Math.round(LEVEL.depth/step)+1,a=new Float32Array(nx*nz);
  for(var z=0;z<nz;z++)for(var x=0;x<nx;x++)a[z*nx+x]=islandHeight(-LEVEL.width/2+x*step,-LEVEL.depth/2+z*step);
  ENV.heightCache={step:step,nx:nx,nz:nz,values:a};
}
function envHeight(x,z){
  var c=ENV.heightCache;if(!c)return islandHeight(x,z);var fx=clamp((x+LEVEL.width/2)/c.step,0,c.nx-1.001),fz=clamp((z+LEVEL.depth/2)/c.step,0,c.nz-1.001),ix=Math.floor(fx),iz=Math.floor(fz),u=fx-ix,v=fz-iz,a=c.values;
  return lerp(lerp(a[iz*c.nx+ix],a[iz*c.nx+ix+1],u),lerp(a[(iz+1)*c.nx+ix],a[(iz+1)*c.nx+ix+1],u),v);
}
function envSandBoundary(positions,index){
  var k=index*3,x=positions[k],z=positions[k+2],polygon=!pointInPolygon(x,z,ISLAND_POLYGON)?ISLAND_POLYGON:pointInPolygon(x,z,RIVER_POLYGON)?RIVER_POLYGON:null;
  if(!polygon)return;var best=null,p={x:x,z:z};polygon.forEach(function(a,i){var q=closestSegment(p,a,polygon[(i+1)%polygon.length]);if(!best||q.distance<best.distance)best=q;});
  var offset=positions[k+1]-envHeight(x,z);positions[k]=best.x;positions[k+2]=best.z;positions[k+1]=envHeight(best.x,best.z)+offset;
}
function envIslandGround(){
  buildEnvironmentHeightCache();
  var scene=WORLD.scenes.island,t=ISLAND_MODULES.sand,positions=[],uv=[],indices=[],grass=[],tile=0,step=t.tile;
  for(var z=-LEVEL.depth/2;z<LEVEL.depth/2;z+=step)for(var x=-LEVEL.width/2;x<LEVEL.width/2;x+=step){
    var cx=x+step/2,cz=z+step/2,offset=positions.length/3,col=Math.round((x+LEVEL.width/2)/step),row=Math.round((z+LEVEL.depth/2)/step),mx=col%2?-1:1,mz=row%2?-1:1;tile++;
    for(var i=0;i<t.positions.length;i+=3){
      var xx=cx+t.positions[i]*mx,zz=cz+t.positions[i+2]*mz,y=envHeight(xx,zz),near=closestRoad('island',xx,zz);
      // Bury the native sand beneath the stone foundation rather than letting
      // two near-coplanar surfaces alternate across the altar's floor.
      y-=.08*(1-smoothstep((distance({x:xx,z:zz},RUINS_PLATFORM)-RUINS_PLATFORM.radius)/.24));
      var coast=eastCaveLocal(xx,zz),caveFloorBlend=(1-smoothstep((Math.abs(coast.x)-1.4)/.3))*(1-smoothstep((coast.z-1.1)/.3))*smoothstep((coast.z+4.0)/.3);
      y-=.07*caveFloorBlend;
      positions.push(xx,y+t.positions[i+1]-.018,zz);uv.push(t.uv[i/3*2],t.uv[i/3*2+1]);
      grass.push(smoothstep(((near?near.distance:8)-1.9)/2)*smoothstep((y-.65)/.8));
    }
    for(var i=0;i<t.indices.length;i+=3){
      var a=offset+t.indices[i],b=offset+t.indices[i+1],c=offset+t.indices[i+2],xx=(positions[a*3]+positions[b*3]+positions[c*3])/3,zz=(positions[a*3+2]+positions[b*3+2]+positions[c*3+2])/3;
      if(!pointInPolygon(xx,zz,ISLAND_POLYGON)||pointInPolygon(xx,zz,RIVER_POLYGON))continue;
      envSandBoundary(positions,a);envSandBoundary(positions,b);envSandBoundary(positions,c);
      indices.push(a,mx*mz<0?c:b,mx*mz<0?b:c);
    }
  }
  var g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setAttribute('envGrass',new THREE.Float32BufferAttribute(grass,1));g.setIndex(indices);g.computeVertexNormals();
  var native;WORLD.library.HY_I01.traverse(function(o){if(o.isMesh&&!native)native=(Array.isArray(o.material)?o.material[0]:o.material).clone();});native.color.setRGB(1,1,1);native.roughness=1;
  native.onBeforeCompile=function(s){s.vertexShader='attribute float envGrass;varying float environmentGrass;\n'+s.vertexShader;s.vertexShader=s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nenvironmentGrass=envGrass;');s.fragmentShader='varying float environmentGrass;\n'+s.fragmentShader;s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\nfloat earthValue=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.32,.55,.18)*(.42+earthValue*1.6),environmentGrass*.88);');};
  mesh(scene,g,native).name='HY_I01_Native_Sand_Surface';ENV.counts.HY_I01=tile;
  // A continuous textured apron supports the coastal edge under the reused soil.
  var sidePositions=[];ISLAND_POLYGON.forEach(function(a,i){var b=ISLAND_POLYGON[(i+1)%ISLAND_POLYGON.length],n=Math.ceil(distance(a,b));for(var j=0;j<n;j++){var x=lerp(a.x,b.x,j/n),z=lerp(a.z,b.z,j/n),xx=lerp(a.x,b.x,(j+1)/n),zz=lerp(a.z,b.z,(j+1)/n),y=islandHeight(x,z),yy=islandHeight(xx,zz);sidePositions.push(x,y,z,x,-2.3,z,xx,yy,zz,xx,yy,zz,x,-2.3,z,xx,-2.3,zz);}});
  var sides=new THREE.BufferGeometry();sides.setAttribute('position',new THREE.Float32BufferAttribute(sidePositions,3));sides.computeVertexNormals();var sideMaterial=mat(0xa48d65,{side:THREE.DoubleSide});mesh(scene,sides,sideMaterial);
  var sea=makeWater(scene,0,-.26,0,83,56);sea.material.opacity=.94;sea.userData.ocean=true;WORLD.water.push(sea);
}
function envRoadPoint(road,along){
  var s=road.samples,index=1;while(index<s.length-1&&s[index].along<along)index++;
  var a=s[index-1],b=s[index],t=clamp((along-a.along)/(b.along-a.along||1),0,1);return {x:lerp(a.x,b.x,t),y:lerp(a.y,b.y,t),z:lerp(a.z,b.z,t),dx:b.x-a.x,dz:b.z-a.z};
}
function envTrimRoadAtAltar(geometry){
  var p=RUINS_PLATFORM,radius=p.radius+.015,sides=64,limit=radius*Math.cos(Math.PI/sides);
  geometry.computeBoundingBox();var bounds=geometry.boundingBox;
  if(bounds.max.x<p.x-radius||bounds.min.x>p.x+radius||bounds.max.z<p.z-radius||bounds.min.z>p.z+radius)return geometry;
  var source=geometry.attributes.position,tex=geometry.attributes.uv,index=geometry.index,positions=[],uv=[],count=index?index.count:source.count;
  function emit(poly){
    for(var i=1;i<poly.length-1;i++)[poly[0],poly[i],poly[i+1]].forEach(function(v){positions.push(v[0],v[1],v[2]);uv.push(v[3],v[4]);});
  }
  for(var tri=0;tri<count;tri+=3){
    var remaining=[];
    for(var corner=0;corner<3;corner++){var k=index?index.getX(tri+corner):tri+corner;remaining.push([source.getX(k),source.getY(k),source.getZ(k),tex.getX(k),tex.getY(k)]);}
    // Subtract the convex circular foundation from each triangle. Each emitted
    // fragment keeps the native road texture; everything inside is discarded.
    for(var side=0;side<sides&&remaining.length>=3;side++){
      var a=(side+.5)*Math.PI*2/sides,nx=Math.cos(a),nz=Math.sin(a),inside=[],outside=[],last=remaining[remaining.length-1];
      var previous=(last[0]-p.x)*nx+(last[2]-p.z)*nz-limit;
      remaining.forEach(function(v){
        var current=(v[0]-p.x)*nx+(v[2]-p.z)*nz-limit;
        if((previous>0)!==(current>0)){
          var t=previous/(previous-current),cut=last.map(function(value,i){return lerp(value,v[i],t);});inside.push(cut);outside.push(cut);
        }
        (current>0?outside:inside).push(v);last=v;previous=current;
      });
      if(outside.length>=3)emit(outside);remaining=inside;
    }
  }
  var trimmed=new THREE.BufferGeometry();trimmed.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));trimmed.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  trimmed.computeVertexNormals();trimmed.computeBoundingBox();trimmed.computeBoundingSphere();geometry.dispose();return trimmed;
}
function envNativeRoad(road){
  var t=REUSE_MODULES.road,positions=[],uv=[],indices=[],step=3.85;
  for(var along=0;along<road.length;along+=step){
    var center=along+step/2,offset=positions.length/3;
    for(var i=0;i<t.positions.length;i+=3){
      var sample=envRoadPoint(road,center+t.positions[i+2]*step/4),n=Math.hypot(sample.dx,sample.dz)||1,side=t.positions[i]*road.width*.78/2.4;
      positions.push(sample.x+sample.dz/n*side,envHeight(sample.x+sample.dz/n*side,sample.z-sample.dx/n*side)+t.positions[i+1]+.025,sample.z-sample.dx/n*side);uv.push(t.uv[i/3*2],t.uv[i/3*2+1]);
    }
    for(var i=0;i<t.indices.length;i+=3)indices.push(offset+t.indices[i],offset+t.indices[i+1],offset+t.indices[i+2]);
  }
  var g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeVertexNormals();
  g=envTrimRoadAtAltar(g);
  var m=WORLD.library.entrance.getObjectByName('Road_01').material.clone();m.polygonOffset=true;m.polygonOffsetFactor=-1;m.polygonOffsetUnits=-2;
  var roadMesh=mesh(WORLD.scenes.island,g,m);roadMesh.name='Tripo_Stone_Path_'+road.id;roadMesh.userData.road=road.id;
}
function envFlood(scene,road){
  var middle=road.length/2,points=road.samples.filter(function(p){return Math.abs(p.along-middle)<1.6;}),p=[],indices=[];
  points.forEach(function(s,i){var n=envRoadPoint(road,s.along),len=Math.hypot(n.dx,n.dz)||1,w=road.width*.53;p.push(s.x-n.dz/len*w,s.y+.16,s.z+n.dx/len*w,s.x+n.dz/len*w,s.y+.16,s.z-n.dx/len*w);if(i<points.length-1){var k=i*2;indices.push(k,k+2,k+1,k+1,k+2,k+3);}});
  var g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setIndex(indices);g.computeVertexNormals();envUV(g,1);
  var water=makeWater(scene,0,0,0,1,1);water.geometry.dispose();water.geometry=g;return water;
}
function envLamp(scene,p){lantern(scene,p.x,p.y+.06,p.z,.9);ENV.lamps=(ENV.lamps||0)+1;if(ENV.lamps>8)return;var l=new THREE.PointLight(0xffbd72,.7,5.5,1.6);l.position.set(p.x,p.y+.9,p.z);scene.add(l);}
function envDressing(){
  var cave=WORLD.scenes.cave,island=WORLD.scenes.island;
  ROOMS.filter(function(r){return r.layer==='cave';}).forEach(function(r){
    var center=r.polygon.reduce(function(c,p){c.x+=p.x/r.polygon.length;c.z+=p.z/r.polygon.length;return c;},{x:0,z:0}),small=!LEVEL.cave_rooms.includes(r.id);
    r.polygon.forEach(function(a,i){var b=r.polygon[(i+1)%r.polygon.length],length=distance(a,b),count=Math.max(1,Math.ceil(length/(small?2.6:3.7)));
      for(var j=0;j<count;j++){
        var t=(j+.2)/count,x=lerp(a.x,b.x,t),z=lerp(a.z,b.z,t),near=closestRoad('cave',x,z),clear=near&&near.distance<near.road.width/2+1.3;
        if(clear)continue;
        if(r.id==='mine'&&z<NODES.mine.z-5.4&&Math.abs(x-NODES.mine.x)<4.9)continue;
        var outward={x:x-center.x,z:z-center.z},L=Math.hypot(outward.x,outward.z)||1;outward.x/=L;outward.z/=L;
        var back=z<center.z+.8,id=back?'HY_C01':'HY10_05',scale=back?[.82,.64,.78]:[1.05,.53,.8];
        if(small)scale=[.53,.40,.62];envAsset('cave',id,{x:x+outward.x*.45,y:r.height-.18,z:z+outward.z*.45},scale,-Math.atan2(b.z-a.z,b.x-a.x));
        envAsset('cave','HY10_13',{x:x+outward.x*.35,y:r.height-1.2,z:z+outward.z*.35},[1.7+(i%2)*.6,1.5,1.4],i*.91+j);
      }
    });
    // Low clusters break up the floor beside the walls without blocking routes.
    for(var i=0;i<7;i++){
      var a=i/7*Math.PI*2,p={x:lerp(center.x,r.polygon[i%r.polygon.length].x,.72),z:lerp(center.z,r.polygon[i%r.polygon.length].z,.72)},near=closestRoad('cave',p.x,p.z);
      if(inHole(p.x,p.z,r.holes)||(near&&near.distance<near.road.width/2+.8))continue;
      if(r.id==='crystal'||r.id==='water')envAsset('cave','HY_C02',{x:p.x,y:r.height,z:p.z},r.id==='crystal'?.55:.32,a);
      else envAsset('cave','HY10_13',{x:p.x,y:r.height-.15,z:p.z},[.55,.42,.65],a);
    }
  });
  ROADS.filter(function(r){return r.layer==='cave';}).forEach(function(r){
    r.samples.forEach(function(p,i){if(i%7!==0||roomAt('cave',p.x,p.z,false))return;var a=r.samples[Math.max(0,i-1)],b=r.samples[Math.min(r.samples.length-1,i+1)],dx=b.x-a.x,dz=b.z-a.z,L=Math.hypot(dx,dz)||1;
      [-1,1].forEach(function(side){var edge={x:p.x-dz/L*(r.width/2+.65)*side,y:p.y-.34,z:p.z+dx/L*(r.width/2+.65)*side};envAsset('cave','HY10_13',edge,[.85,.68,.8],i*.8);if(i%21===0&&side===1)envLamp(cave,{x:edge.x,y:p.y,z:edge.z});});
    });
  });
  // Coastline rocks, palm groves and native Tripo undergrowth fill the island.
  ISLAND_POLYGON.forEach(function(a,i){var b=ISLAND_POLYGON[(i+1)%ISLAND_POLYGON.length],count=Math.ceil(distance(a,b)/3.8);for(var j=0;j<count;j++){var x=lerp(a.x,b.x,j/count),z=lerp(a.z,b.z,j/count),near=closestRoad('island',x,z);if(near&&near.distance<2.2)continue;envAsset('island','HY10_13',{x:x,y:islandHeight(x,z)-1.0,z:z},[1.9,1.7+(i%3)*.25,1.7],i+j);}});
  var palms=0;
  for(var i=0;i<650;i++){
    var x=((i*.61803398875)%1-.5)*LEVEL.width*.98,z=((i*.75487766625)%1-.5)*LEVEL.depth*.98;if(!pointInPolygon(x,z,ISLAND_POLYGON)||pointInPolygon(x,z,RIVER_POLYGON))continue;
    var near=closestRoad('island',x,z),room=roomAt('island',x,z,false);if((near&&near.distance<2.0)||(room&&distance({x:x,z:z},NODES[room.id])<3.3))continue;
    var y=islandHeight(x,z),size=.8+(i%5)*.15;envAsset('island','HY10_14',{x:x,y:y-.03,z:z},size,i*1.7);
    if(i%3===0&&palms<70){envAsset('island','HY_I02',{x:x,y:y-.05,z:z},.94+(i%4)*.12,i*1.7);palms++;}
    if(i%5===0)envAsset('island','HY10_13',{x:x+.8,y:y-.15,z:z+.5},[1.0,.85,1.2],i);
  }
  // A few warm lamps and small luminous mushrooms provide scale and landmarks.
  ['cave_camp','water','sanctuary','mine','crystal'].forEach(function(id){var p=NODES[id];envLamp(cave,{x:p.x-2.0,y:p.y,z:p.z+.8});});
  var gp=NODES.green_pool;
  for(var i=0;i<6;i++){var x=gp.x-1.3+(i%3)*.42,z=gp.z-1.5+Math.floor(i/3)*.45,h=.26+(i%3)*.08;mesh(cave,new THREE.CylinderGeometry(.035,.05,h,5),mat(0x2f7d8f),x,gp.y+h/2,z);mesh(cave,new THREE.SphereGeometry(.18,8,5,0,Math.PI*2,0,Math.PI/2),mat(0x8ae9ed,{emissive:color(0x46c9d4),emissiveIntensity:.7}),x,gp.y+h,z);}
  var light=new THREE.PointLight(0x50d9df,1.7,7,1.5);light.position.set(gp.x,gp.y+1.2,gp.z-1);cave.add(light);
}

/* The seven independent Tripo island models, fitted to shared walking geometry. */
function envRoadSlice(road,start,end){
  var s=[],p=envRoadPoint(road,start);s.push({x:p.x,y:p.y,z:p.z,along:0});
  road.samples.forEach(function(p){if(p.along>start&&p.along<end)s.push({x:p.x,y:p.y,z:p.z,along:p.along-start});});
  p=envRoadPoint(road,end);s.push({x:p.x,y:p.y,z:p.z,along:end-start});
  return Object.assign({},road,{samples:s,length:end-start});
}
function envTripoSpan(road,id){
  var template=WORLD.library[id];template.updateMatrixWorld(true);
  template.traverse(function(part){
    if(!part.isMesh)return;var g=part.geometry.clone();g.applyMatrix4(part.matrixWorld);var p=g.attributes.position;
    for(var i=0;i<p.count;i++){
      var along=clamp((p.getZ(i)/8+.5)*road.length,0,road.length),at=envRoadPoint(road,along),len=Math.hypot(at.dx,at.dz)||1,side=p.getX(i)*road.width/(id==='HY_I05'?2.4:3.0);
      p.setXYZ(i,at.x+at.dz/len*side,envHeight(at.x,at.z)+p.getY(i)+.045,at.z-at.dx/len*side);
    }
    p.needsUpdate=true;g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();var o=mesh(WORLD.scenes.island,g,part.material);o.name=id+'_'+road.id;o.userData.asset=id;o.userData.road=road.id;o.castShadow=true;
  });
  // A slim backing under the native planks keeps atlas/model gaps from exposing sand.
  var positions=[],indices=[],w=road.width*.49;
  road.samples.forEach(function(p,i){
    var at=envRoadPoint(road,p.along),len=Math.hypot(at.dx,at.dz)||1,y=envHeight(p.x,p.z)+.014;
    positions.push(p.x-at.dz/len*w,y,p.z+at.dx/len*w,p.x+at.dz/len*w,y,p.z-at.dx/len*w);
    if(i<road.samples.length-1){var k=i*2;indices.push(k,k+2,k+1,k+1,k+2,k+3);}
  });
  var backing=new THREE.BufferGeometry();backing.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));backing.setIndex(indices);backing.computeVertexNormals();backing.computeBoundingBox();backing.computeBoundingSphere();
  var underlay=mesh(WORLD.scenes.island,backing,ENV.wood);underlay.name='Timber_Deck_Backing_'+road.id;underlay.userData.road=road.id;
  ENV.counts[id]=(ENV.counts[id]||0)+1;
}
function envIslandRoad(road){
  if(road.id==='dock-camp'){envTripoSpan(road,'HY_I06');return;}
  var spans=[],start=null;
  road.samples.forEach(function(p,i){var over=pointInPolygon(p.x,p.z,RIVER_POLYGON);if(over&&start===null)start=Math.max(0,p.along-1.0);if(start!==null&&(!over||i===road.samples.length-1)){spans.push([start,Math.min(road.length,p.along+1.0)]);start=null;}});
  var merged=[];spans.forEach(function(s){var last=merged[merged.length-1];if(last&&s[0]<last[1]+.7)last[1]=s[1];else merged.push(s);});
  var cursor=0;merged.forEach(function(s){if(s[0]-cursor>.05)envNativeRoad(envRoadSlice(road,cursor,s[0]+.08));envTripoSpan(envRoadSlice(road,s[0],s[1]),'HY_I05');cursor=s[1]-.08;});
  if(road.length-cursor>.05)envNativeRoad(envRoadSlice(road,cursor,road.length));
}
function envIslandDock(){
  var scene=WORLD.scenes.island,p=NODES.dock,yaw=Math.atan2(-.025*LEVEL.width,.031*LEVEL.depth),dx=Math.sin(yaw),dz=Math.cos(yaw);
  asset('HY_I06',scene,{x:p.x+dx*.4,y:p.y+.018,z:p.z+dz*.4},[1,1,.6],yaw);
  var boat=asset('HY_I07',scene,{x:p.x+dx*1.5+dz*2.25,y:-.58,z:p.z+dz*1.5-dx*2.25},1,yaw);
  WORLD.dynamic.boat={root:boat,origin:boat.position.clone()};label(scene,'返航码头',{x:p.x,y:3.7,z:p.z},5.5,true);
  // Mooring ropes attach to the native dock and hull; the boat remains independent.
  var moorings=new THREE.Group();scene.add(moorings);WORLD.dynamic.moorings=moorings;
  [-.7,.7].forEach(function(t){tube(moorings,{x:boat.position.x+dx*t,y:.18,z:boat.position.z+dz*t},{x:p.x+dx*(1.5+t)+dz*1.4,y:p.y+.25,z:p.z+dz*(1.5+t)-dx*1.4},.025,ENV.wood);});
}
function envIslandWaterscape(){
  var scene=WORLD.scenes.island,lake=worldPoint([.487,.37,.83]);
  // Keep the original map's compact basin and narrow waterfall between its cliffs.
  var lakeModel=asset('HY_I04',scene,lake,[.98,.72,.88],0,true);lakeModel.name='Tripo_Cliff_Basin';envNativeWaterMotion(lakeModel,false);ENV.counts.HY_I04=1;
  var fall=worldPoint([.49,.282,.84]),fallModel=asset('HY_I03',scene,fall,[.68,1,.88],0,true);fallModel.name='Tripo_Embedded_Waterfall';envNativeWaterMotion(fallModel,true);ENV.counts.HY_I03=1;
  var pool=makeWater(scene,lake.x,.846,lake.z,6.4,3.7);pool.name='Lake_Surface_Ripples';pool.material.color=color(0x267f9b);pool.material.opacity=.13;WORLD.water.push(pool);
  var placements=[];
  function bankRock(x,z,sx,sz,top,seed){
    var near=closestRoad('island',x,z),radius=Math.hypot(.75*sx,.70*sz),clear=near?near.distance-near.road.width/2-.32:radius;
    if(clear<.55)return;
    var fit=Math.min(1,clear/radius);sx*=fit;sz*=fit;
    var base=lake.y-.38,height=Math.max(1.05,top-base),layers=Math.ceil(height/1.95),rise=height/layers;
    for(var level=0;level<layers;level++){
      // Keep each native boulder squat instead of stretching it into a spike.
      var inset=1-level/layers*.12,offset=level?Math.sin(seed+level*1.8)*.17:0;
      envAsset('island','HY10_13',{x:x+offset,y:base+rise*level-.06,z:z+Math.cos(seed+level)*.12},[sx*inset,(rise+.35)/1.2,sz*inset],seed+level*.57,'lake-basalt');
      if(level>0&&seed%2<.8){var toward=new THREE.Vector2(lake.x-x,lake.z-z).normalize();envAsset('island','HY10_14',{x:x+toward.x*.5,y:base+rise*level+.25,z:z+toward.y*.5},.42,seed+level,'lake-foliage');}
    }
    placements.push({x:x,z:z,radius:Math.hypot(.75*sx,.70*sz),height:height});
    if(seed%3<1.7){
      envAsset('island','HY10_13',{x:x+.10,y:top-.28,z:z-.08},[sx*.9,.48,sz*.85],seed+.8,'lake-basalt');
      envAsset('island','HY10_14',{x:x,y:top+.09,z:z},.72+(seed%1)*.28,seed*1.7,'lake-foliage');
    }
  }
  // Dress the actual basin cut with overlapping native rock columns and uneven caps.
  RIVER_POLYGON.forEach(function(a,i){var b=RIVER_POLYGON[(i+1)%RIVER_POLYGON.length];
    if(Math.min(a.z,b.z)>lake.z+4.1)return;
    var count=Math.ceil(distance(a,b)/1.85);
    for(var j=0;j<count;j++){
      var t=(j+.28)/count,x=lerp(a.x,b.x,t),z=lerp(a.z,b.z,t);
      if(z>lake.z+4.1||Math.abs(x-fall.x)<2.1&&z<fall.z+1.7)continue;
      var inward=new THREE.Vector2(lake.x-x,lake.z-z).normalize();x+=inward.x*.22;z+=inward.y*.22;
      var seed=i*.83+j*.61;bankRock(x,z,1.6+(j%2)*.35,1.55,envHeight(x,z)+.18+Math.sin(seed)*.35,seed);
    }
  });
  // The front of the Tripo waterfall remains visible; the side masses join the mountain.
  [-1,1].forEach(function(side){bankRock(fall.x+side*2.32,fall.z+.08,1.55,1.85,5.96,side+3.4);});
  [[-3.7,1.4,.9],[3.8,1.1,.7],[-4.7,-.7,.7],[2.9,-1.4,.6],[-1.8,2.6,.48]].forEach(function(p,i){
    envAsset('island','HY10_13',{x:lake.x+p[0],y:lake.y-.19,z:lake.z+p[1]},[p[2],p[2]*.72,p[2]*.86],i*.91,'lake-basalt');
    if(i<2)envAsset('island','HY10_14',{x:lake.x+p[0],y:lake.y+p[2]*.67,z:lake.z+p[1]},p[2]*.49,i,'lake-foliage');
  });
  envLakeLilyPads(scene,lake);
  var foam=mat(0xc8f5ee,{transparent:true,opacity:.17,depthWrite:false,side:THREE.DoubleSide});
  [.54,.86,1.18].forEach(function(r,i){var g=new THREE.RingGeometry(r,r+.028,48);g.rotateX(-Math.PI/2);var ring=mesh(scene,g,foam,fall.x,.859+i*.002,fall.z+1.25);ring.scale.z=.56;ring.name='Waterfall_Landing_Ripple';});
  WORLD.dynamic.islandWaterscape={lake:lake,fall:fall,bankRocks:placements};
  // Continue small shoreline rocks down the river beyond the main basin.
  RIVER_POLYGON.forEach(function(a,i){var b=RIVER_POLYGON[(i+1)%RIVER_POLYGON.length],count=Math.ceil(distance(a,b)/2.3);for(var j=0;j<count;j++){
    var x=lerp(a.x,b.x,j/count),z=lerp(a.z,b.z,j/count),near=closestRoad('island',x,z);
    if(near&&near.distance<near.road.width/2+1.0)continue;
    if(z<lake.z+4.1)continue;
    envAsset('island','HY10_13',{x:x,y:envHeight(x,z)-.65,z:z},[1.3,1.45,1.1],i+j*.7);
  }});
}
function envLakeLilyPads(scene,lake){
  var material=mat(0x708e3f,{roughness:.85,side:THREE.DoubleSide});
  [[-4.3,-1.2,.30],[-3.8,-1.0,.34],[-4.6,-.55,.27],[-4.0,-.35,.36],[-3.25,-.65,.26],[-4.8,.05,.25],[-3.6,.24,.30],[-2.9,-.12,.22]].forEach(function(p,i){
    var shape=new THREE.Shape();shape.moveTo(0,0);
    for(var j=0;j<=24;j++){var a=.16+j/24*(Math.PI*2-.32);shape.lineTo(Math.cos(a)*p[2],Math.sin(a)*p[2]);}shape.closePath();
    var g=new THREE.ShapeGeometry(shape);g.rotateX(-Math.PI/2);var pad=mesh(scene,g,material,lake.x+p[0],.865+i*.001,lake.z+p[1]);pad.rotation.y=i*.73;pad.name='Lake_Lily_Pad';
  });
}
function envNativeWaterMotion(object,fall){
  object.traverse(function(o){if(!o.isMesh)return;(Array.isArray(o.material)?o.material:[o.material]).forEach(function(m){
    m.userData.coastalWaterPalette=true;m.userData.isWaterfall=fall;m.userData.waterCenter=[object.position.x,object.position.z];
    m.onBeforeCompile=function(s){
      s.uniforms.tideTime=WORLD.timeUniform;
      s.uniforms.nativeWaterCenter={value:new THREE.Vector2(object.position.x,object.position.z)};
      s.vertexShader='varying vec3 nativeWaterPoint;\n'+s.vertexShader;
      s.vertexShader=s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nnativeWaterPoint=(modelMatrix*vec4(position,1.0)).xyz;');
      s.fragmentShader='uniform float tideTime;uniform vec2 nativeWaterCenter;varying vec3 nativeWaterPoint;\n'+s.fragmentShader;
      var flow=fall?'nativeWaterPoint.y*24.0+tideTime*5.0':'nativeWaterPoint.x*4.0+nativeWaterPoint.z*3.0+tideTime*1.1';
      var waterTone=fall?'vec3(.025,.24,.31)*(.75+nativeTone),nativeWaterMask*.18':'vec3(.008,.105,.17)*(.6+nativeTone*.45),nativeWaterMask*(.55+nativeBasinDepth*.28)';
      s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\nfloat nativeWaterMask=smoothstep(.02,.15,min(diffuseColor.g-diffuseColor.r,diffuseColor.b-diffuseColor.r));float nativeLeafMask=smoothstep(.025,.13,diffuseColor.g-max(diffuseColor.r,diffuseColor.b));float nativeTone=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));vec3 coastalStone=vec3(.18,.22,.25)*(.6+nativeTone*1.1);diffuseColor.rgb=mix(diffuseColor.rgb,coastalStone,(1.0-nativeWaterMask)*(1.0-nativeLeafMask)*.92);float nativeBasinDepth=1.0-smoothstep(.25,1.0,length((nativeWaterPoint.xz-nativeWaterCenter)/vec2(6.8,4.4)));diffuseColor.rgb=mix(diffuseColor.rgb,'+waterTone+');diffuseColor.rgb+=nativeWaterMask*sin('+flow+')*.018;');
      s.fragmentShader=s.fragmentShader.replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.28,nativeWaterMask);');
    };m.customProgramCacheKey=function(){return 'tripo-native-water-'+(fall?'fall':'lake');};
  });});
}


export { envTiled, initEnvironment, envFadeMaterial, envAsset, flushEnvironment, envRoomGeometry, envCaveGround, buildEnvironmentHeightCache, envHeight, envSandBoundary, envIslandGround, envRoadPoint, envTrimRoadAtAltar, envNativeRoad, envFlood, envLamp, envDressing, envRoadSlice, envTripoSpan, envIslandRoad, envIslandDock, envIslandWaterscape, envLakeLilyPads, envNativeWaterMotion, ENV };
