import * as THREE from 'three';

const canvas = document.getElementById('cv');
export const renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.6));renderer.setSize(innerWidth,innerHeight);renderer.outputEncoding=THREE.sRGBEncoding;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.02;
renderer.localClippingEnabled=true;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;
export const MAXANISO = renderer.capabilities.getMaxAnisotropy();
export const camera = new THREE.PerspectiveCamera(48,innerWidth/innerHeight,.15,270);
export const camPos = new THREE.Vector3(0,76,48), camLook = new THREE.Vector3(0,0,0);
