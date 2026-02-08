import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

let scene, camera, renderer, controls, gridHelper;
let orderList = [];
let jsonData = [];
const colorCache = {}; 

init3D();
loadJSON();

document.getElementById("addBtn").onclick = addToList;
document.getElementById("calcBtn").onclick = calculatePallets;

function init3D() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x111111);

    const container = document.getElementById("threeContainer");
    camera = new THREE.PerspectiveCamera(60, container.clientWidth / 500, 1, 50000);
    camera.position.set(2000, 2000, 2000);

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(container.clientWidth, 500);
    container.innerHTML = ""; 
    container.appendChild(renderer.domElement);

    controls = new OrbitControls(camera, renderer.domElement);
    scene.add(new THREE.AmbientLight(0xffffff, 0.8));
    const sun = new THREE.DirectionalLight(0xffffff, 0.6);
    sun.position.set(1000, 2000, 1000);
    scene.add(sun);

    updateGrid(5000); 
    animate();
}

function updateGrid(size) {
    if (gridHelper) scene.remove(gridHelper);
    gridHelper = new THREE.GridHelper(size, 50, 0x444444, 0x222222);
    scene.add(gridHelper);
}

function getColor(code) {
    if (!colorCache[code]) {
        colorCache[code] = new THREE.Color(`hsl(${Math.random() * 360}, 75%, 55%)`);
    }
    return colorCache[code];
}

async function loadJSON() {
    try {
        const res = await fetch("products.json");
        const data = await res.json();
        jsonData = data.products || data.items || data;
    } catch (e) { console.error("JSON Yükleme Hatası"); }
}

function addToList() {
    const codeInput = document.getElementById("productCode");
    const qtyInput = document.getElementById("productQty");
    const code = codeInput.value.trim().toUpperCase();
    const qty = parseInt(qtyInput.value);

    const product = jsonData.find(p => (p.code || p.urun_kodu) === code);
    if (!product || !qty) return alert("Hatalı giriş! Kod JSON'da olmalı ve miktar girilmelidir.");

    orderList.push({ code, qty, details: product });

    const li = document.createElement("li");
    const colorHex = getColor(code).getStyle();
    li.innerHTML = `<span style="display:inline-block; width:10px; height:10px; background:${colorHex}; margin-right:8px; border-radius:50%;"></span>
                    <b>${code}</b> : ${qty} Adet`;
    document.getElementById("productList").appendChild(li);
    codeInput.value = ""; qtyInput.value = "";
}

function calculatePallets() {
    const items = [];
    scene.traverse(obj => { if (obj.userData.isPalletItem) items.push(obj); });
    items.forEach(i => scene.remove(i));

    let palletIdx = 0;
    const palletsPerRow = 3; 
    const gap = 300; 
    let reportHtml = "<h3>📊 Lojistik Planlama Raporu</h3>";

    orderList.forEach(order => {
        const p = order.details;
        const colCount = Math.floor(p.palletWidth / p.boxWidth);
        const rowCount = Math.floor(p.palletDepth / p.boxDepth);
        const layerCount = Math.floor(p.maxHeight / p.boxHeight);
        const capacity = colCount * rowCount * layerCount;
        
        const totalNeeded = Math.ceil(order.qty / capacity);
        const lastPalletQty = order.qty % capacity === 0 ? capacity : order.qty % capacity;
        
        const color = getColor(order.code);

        reportHtml += `
            <div style="border-left: 5px solid ${color.getStyle()}; padding: 10px; background: #2a2a2a; margin-bottom: 15px; border-radius: 4px;">
                <strong style="color: ${color.getStyle()}; font-size: 16px;">${order.code}</strong><br>
                <small>• 1 Palet Kapasitesi: <b>${capacity} kutu</b></small><br>
                <small>• Toplam Palet: <b>${totalNeeded} adet</b></small><br>
                <small>• Son Paletteki Ürün: <b style="color:#ffcc00">${lastPalletQty} adet</b></small>
            </div>
        `;

        let remain = order.qty;
        while (remain > 0) {
            const currentQty = Math.min(remain, capacity);
            const gridRow = Math.floor(palletIdx / palletsPerRow);
            const gridCol = palletIdx % palletsPerRow;
            
            const posX = gridCol * (p.palletWidth + gap);
            const posZ = gridRow * (p.palletDepth + gap);
            
            drawPallet(p, posX, posZ, currentQty, colCount, rowCount, color);
            remain -= currentQty;
            palletIdx++;
        }
    });

    document.getElementById("resultText").innerHTML = reportHtml;
    focusCameraAndGrid();
}

function drawPallet(p, x, z, qty, cols, rows, color) {
    const pGeo = new THREE.BoxGeometry(p.palletWidth, 12, p.palletDepth);
    const pMesh = new THREE.Mesh(pGeo, new THREE.MeshStandardMaterial({ color: 0x4a2f1b }));
    pMesh.position.set(x, 6, z);
    pMesh.userData.isPalletItem = true;
    scene.add(pMesh);

    let count = 0;
    const layers = Math.ceil(qty / (cols * rows));
    for (let l = 0; l < layers; l++) {
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                if (count >= qty) break;
                const bGeo = new THREE.BoxGeometry(p.boxWidth - 1, p.boxHeight - 1, p.boxDepth - 1);
                const box = new THREE.Mesh(bGeo, new THREE.MeshStandardMaterial({ color: color }));
                
                const px = x + (c * p.boxWidth - p.palletWidth / 2 + p.boxWidth / 2);
                const py = 12 + (l * p.boxHeight + p.boxHeight / 2);
                const pz = z + (r * p.boxDepth - p.palletDepth / 2 + p.boxDepth / 2);

                box.position.set(px, py, pz);
                box.add(new THREE.LineSegments(new THREE.EdgesGeometry(bGeo), new THREE.LineBasicMaterial({color: 0x000000, opacity: 0.2, transparent: true})));
                box.userData.isPalletItem = true;
                scene.add(box);
                count++;
            }
        }
    }
}

function focusCameraAndGrid() {
    const box = new THREE.Box3();
    scene.traverse(obj => { if (obj.userData.isPalletItem) box.expandByObject(obj); });
    if (box.isEmpty()) return;

    const center = new THREE.Vector3(); box.getCenter(center);
    const size = new THREE.Vector3(); box.getSize(size);
    const maxArea = Math.max(size.x, size.z) * 2 + 1000;
    updateGrid(maxArea);

    const maxDim = Math.max(size.x, size.y, size.z);
    const dist = maxDim / (2 * Math.tan(Math.PI * camera.fov / 360));
    
    camera.position.set(center.x + dist * 1.5, center.y + dist * 1.5, center.z + dist * 1.5);
    controls.target.copy(center);
    controls.update();
}

function animate() { requestAnimationFrame(animate); renderer.render(scene, camera); }