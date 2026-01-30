"use strict";

window.onload = init;

let gl;
let canvas;
let program;

// atrybuty
let aPosition;
let aNormal;

// zmienne jednorodne
let uModel;
let uView;
let uProjection;
let uNormalMatrix;

let uViewPos;
let uColor;

// scena i modele
let models = [];
let nextId = 1;
let selectedId = null;

/*
* funkcja inicjuje WebGL, shadery, UI i startuje render loop
*/
function init()
{
    initGL();
    setupShaders();
    setupUI();

    // domyślny model
    addModel("Sphere");

    requestAnimationFrame(loop);
}

/*
* funkcja pobiera kontekst WebGL oraz ustawia podstawowe parametry
*/
function initGL()
{
    canvas = document.getElementById("gl-canvas");
    if (!canvas)
    {
        alert("Nie znaleziono canvas gl-canvas!");
        throw new Error("Canvas not found!");
    }

    gl = WebGLUtils.setupWebGL(canvas);
    if (!gl)
    {
        alert("WebGL jest niedostępny!");
        throw new Error("WebGL isn't available!");
    }

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.2, 0.2, 0.2, 1.0);
    gl.enable(gl.DEPTH_TEST);
}

/*
* funkcja kompiluje shadery i pobiera lokalizacje atrybutów / zmiennych jednorodnych
*/
function setupShaders()
{
    program = createProgramFromSources(gl, vertexShaderSource, fragmentShaderSource);
    gl.useProgram(program);

    // atrybuty
    aPosition = gl.getAttribLocation(program, "aPosition");
    aNormal   = gl.getAttribLocation(program, "aNormal");

    // zmienne jednorodne
    uModel        = gl.getUniformLocation(program, "uModel");
    uView         = gl.getUniformLocation(program, "uView");
    uProjection   = gl.getUniformLocation(program, "uProjection");
    uNormalMatrix = gl.getUniformLocation(program, "uNormalMatrix");

    uViewPos      = gl.getUniformLocation(program, "uViewPos");
    uColor        = gl.getUniformLocation(program, "uColor");
}

/*
* pętla animacji
*/
function loop()
{
    render();
    requestAnimationFrame(loop);
}

/*
* funkcja renderuje scene
*/
function render()
{
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(program);

    let aspect = canvas.width / canvas.height;
    mat4.perspective(P, degToRad(45), aspect, 0.1, 100.0);
    gl.uniformMatrix4fv(uProjection, false, P);

    vec3.set(eye, 0, 0, 8);
    mat4.lookAt(V, eye, center, up);
    gl.uniformMatrix4fv(uView, false, V);
    gl.uniform3fv(uViewPos, eye);

    var wire = false;
    var wireEl = document.getElementById("wire");
    if (wireEl)
    {
        wire = wireEl.checked;
    }

    for (var i = 0; i < models.length; i++)
    {
        var m = models[i];

        mat4.identity(M);

        mat4.translate(M, M, m.transform.pos);
        mat4.rotateZ(M, M, degToRad(m.transform.rot[2]));
        mat4.rotateY(M, M, degToRad(m.transform.rot[1]));
        mat4.rotateX(M, M, degToRad(m.transform.rot[0]));
        mat4.scale(M, M, [m.transform.scale, m.transform.scale, m.transform.scale]);

        gl.uniformMatrix4fv(uModel, false, M);

        // macierz normalnych
        mat3.normalFromMat4(N, M);
        gl.uniformMatrix3fv(uNormalMatrix, false, N);

        // kolor obiektu
        gl.uniform3fv(uColor, new Float32Array(m.color)); // WebGL lubi typowane tablice

        // atrybuty - pozycja
        gl.bindBuffer(gl.ARRAY_BUFFER, m.vboPos);
        gl.enableVertexAttribArray(aPosition);
        gl.vertexAttribPointer(aPosition, 3, gl.FLOAT, false, 0, 0);

        // atrybuty normalnych
        gl.bindBuffer(gl.ARRAY_BUFFER, m.vboNorm);
        gl.enableVertexAttribArray(aNormal);
        gl.vertexAttribPointer(aNormal, 3, gl.FLOAT, false, 0, 0);

        // rysowanie - siatka lub wypełnienie
        if (wire)
        {
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.wireIbo);
            gl.drawElements(gl.LINES, m.wireIbo.numItems, gl.UNSIGNED_SHORT, 0);
        }
        else
        {
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.triIbo);
            gl.drawElements(gl.TRIANGLES, m.triIbo.numItems, gl.UNSIGNED_SHORT, 0);
        }
    }
}

/*
* UI setup
*/
function setupUI()
{
    document.getElementById("add").addEventListener("click", function()
    {
        let type = document.getElementById("type").value;
        addModel(type);
    });

    document.getElementById("remove").addEventListener("click", function()
    {
        removeSelected();
    });

    let list = document.getElementById("list");
    list.addEventListener("change", function()
    {
        let v = list.value;
        selectedId = v ? parseInt(v, 10) : null;
        syncUIFromSelected();
        updateRotLabels();
    });

    // suwaki transformacji
     let sliderIds = ["posX","posY","posZ","rotX","rotY","rotZ","scale"];
    for (let i = 0; i < sliderIds.length; i++)
    {
        (function(id){
            document.getElementById(id).addEventListener("input", function(){
                syncSelectedFromUI();
                updateRotLabels();
            });
        })(sliderIds[i]);
    }

    // wybieranie koloru 
    let colorInput = document.getElementById("color");
    if (colorInput)
    {
        colorInput.addEventListener("input", function()
        {
            let m = selectedModel();
            if (!m) return;
            m.color = hexToRgb(this.value);
        });
    }

    updateListUI();
    syncUIFromSelected();
    updateRotLabels();
}

/*
* dodaje model i tworzy bufory
*/
function addModel(type)
{
    let mesh;
    if (type === "Cube") mesh = createCube();
    else if (type === "Sphere") mesh = createSphere(18, 18);
    else if (type === "Cone") mesh = createCone(32);
    else if (type === "Cylinder") mesh = createCylinder(24);
    else mesh = createCube();

    let id = nextId++;

    // bufory wierzchołków
    let vboPos  = createVBO(mesh.positions, 3);
    let vboNorm = createVBO(mesh.normals, 3);

    // bufory indeksów: trójkąty + linie
    let triIbo  = createIBO(mesh.indices);
    let wireIbo = createIBO(buildWireIndices(mesh.indices));

    let model =
    {
        id: id,
        name: type + " " + id,
        type: type,

        vboPos: vboPos,
        vboNorm: vboNorm,
        triIbo: triIbo,
        wireIbo: wireIbo,

        transform:
        {
            pos: [0, 0, 0],
            rot: [0, 0, 0],
            scale: 1
        },

        color: [0.533, 0.533, 1.0]
    };

    models.push(model);
    selectedId = id;

    updateListUI();
    syncUIFromSelected();
    updateRotLabels();
}

/*
* usuwa zaznaczony model
*/
function removeSelected()
{
    if (selectedId == null) return;

     let idx = -1;
    for (let i = 0; i < models.length; i++)
    {
        if (models[i].id === selectedId)
        {
            idx = i;
            break;
        }
    }

    if (idx >= 0)
    {
        models.splice(idx, 1);

        if (models.length > 0)
            selectedId = models[0].id;
        else
            selectedId = null;

        updateListUI();
        syncUIFromSelected();
        updateRotLabels();
    }
}

/*
* zwraca wybrany model
*/
function selectedModel()
{
    for (let i = 0; i < models.length; i++)
    {
        if (models[i].id === selectedId) return models[i];
    }
    return null;
}

/*
* aktualizuje listę modeli (select)
*/
function updateListUI()
{
    let sel = document.getElementById("list");
    sel.innerHTML = "";

    for (let m of models)
    {
        let o = document.createElement("option");
        o.value = m.id;
        o.text = m.name;
        if (m.id === selectedId) o.selected = true;
        sel.appendChild(o);
    }
}

/*
* synchronizuje UI na podstawie wybranego modelu
*/
function syncUIFromSelected()
{
    let m = selectedModel();
    if (!m) return;

    document.getElementById("posX").value = m.transform.pos[0];
    document.getElementById("posY").value = m.transform.pos[1];
    document.getElementById("posZ").value = m.transform.pos[2];

    document.getElementById("rotX").value = m.transform.rot[0];
    document.getElementById("rotY").value = m.transform.rot[1];
    document.getElementById("rotZ").value = m.transform.rot[2];

    document.getElementById("scale").value = m.transform.scale;

    let colorInput = document.getElementById("color");
    if (colorInput) colorInput.value = rgbToHex(m.color);
}

/*
* synchronizuje wybrany model na podstawie UI
*/
function syncSelectedFromUI()
{
    let m = selectedModel();
    if (!m) return;

    m.transform.pos[0] = parseFloat(document.getElementById("posX").value);
    m.transform.pos[1] = parseFloat(document.getElementById("posY").value);
    m.transform.pos[2] = parseFloat(document.getElementById("posZ").value);

    m.transform.rot[0] = parseFloat(document.getElementById("rotX").value);
    m.transform.rot[1] = parseFloat(document.getElementById("rotY").value);
    m.transform.rot[2] = parseFloat(document.getElementById("rotZ").value);

    m.transform.scale = parseFloat(document.getElementById("scale").value);
}

/*
* etykiety obok suwaków rotacji
*/
function updateRotLabels()
{
    document.getElementById("rotXVal").textContent = document.getElementById("rotX").value + "°";
    document.getElementById("rotYVal").textContent = document.getElementById("rotY").value + "°";
    document.getElementById("rotZVal").textContent = document.getElementById("rotZ").value + "°";
}

// tworzenie buforów
function createVBO(data, itemSize)
{
    let buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    buffer.itemSize = itemSize;
    buffer.numItems = data.length / itemSize;
    return buffer;
}

function createIBO(data)
{
    let buffer = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(data), gl.STATIC_DRAW);
    buffer.numItems = data.length;
    return buffer;
}

// budowanie siatki
function buildWireIndices(tri)
{
    let edges = new Set();
    let out = [];

    function add(a, b)
    {
        let x = Math.min(a, b);
        let y = Math.max(a, b);
        let key = x + "," + y;
        if (!edges.has(key))
        {
            edges.add(key);
            out.push(x, y);
        }
    }

    for (let i = 0; i < tri.length; i += 3)
    {
        let a = tri[i], b = tri[i + 1], c = tri[i + 2];
        add(a, b);
        add(b, c);
        add(c, a);
    }

    return out;
}

// dane koloru
function rgbToHex(arr)
{
    function c(v)
    {
        let x = Math.max(0, Math.min(255, Math.round(v * 255)));
        return x.toString(16).padStart(2, "0");
    }
    return "#" + c(arr[0]) + c(arr[1]) + c(arr[2]);
}

function hexToRgb(hex)
{
    if (hex[0] === "#") hex = hex.slice(1);
    return [
        parseInt(hex.slice(0, 2), 16) / 255,
        parseInt(hex.slice(2, 4), 16) / 255,
        parseInt(hex.slice(4, 6), 16) / 255
    ];
}

// tworzenie geometrii
// tworzy sześcian
function createCube()
{
    let positions =
    [
        -1,-1, 1,  1,-1, 1,  1, 1, 1,  -1, 1, 1,
        -1,-1,-1, -1, 1,-1,  1, 1,-1,  1,-1,-1,
        -1, 1,-1, -1, 1, 1,  1, 1, 1,  1, 1,-1,
        -1,-1,-1,  1,-1,-1,  1,-1, 1, -1,-1, 1,
         1,-1,-1,  1, 1,-1,  1, 1, 1,  1,-1, 1,
        -1,-1,-1, -1,-1, 1, -1, 1, 1, -1, 1,-1
    ];

    let normals =
    [
         0,0,1,  0,0,1,  0,0,1,  0,0,1,
         0,0,-1, 0,0,-1, 0,0,-1, 0,0,-1,
         0,1,0,  0,1,0,  0,1,0,  0,1,0,
         0,-1,0, 0,-1,0, 0,-1,0, 0,-1,0,
         1,0,0,  1,0,0,  1,0,0,  1,0,0,
        -1,0,0, -1,0,0, -1,0,0, -1,0,0
    ];

    let indices = [];
    for (let i = 0; i < 6; i++)
    {
        let o = i * 4;
        indices.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }

    return { positions: positions, normals: normals, indices: indices };
}

// tworzy sferę
function createSphere(lat, lon)
{
    let positions = [];
    let normals = [];
    let indices = [];

    for (let y = 0; y <= lat; y++)
    {
        let v = y / lat;
        let theta = v * Math.PI;

        for (let x = 0; x <= lon; x++)
        {
            let u = x / lon;
            let phi = u * 2 * Math.PI;

            let px = Math.sin(theta) * Math.cos(phi);
            let py = Math.cos(theta);
            let pz = Math.sin(theta) * Math.sin(phi);

            positions.push(px, py, pz);
            normals.push(px, py, pz);
        }
    }

    for (let y = 0; y < lat; y++)
    {
        for (let x = 0; x < lon; x++)
        {
            let i1 = y * (lon + 1) + x;
            let i2 = i1 + lon + 1;
            indices.push(i1, i2, i1 + 1);
            indices.push(i2, i2 + 1, i1 + 1);
        }
    }

    return { positions: positions, normals: normals, indices: indices };
}

// tworzy stożek
function createCone(slices)
{
    let positions = [];
    let normals = [];
    let indices = [];

    // wierzchołek
    positions.push(0, 1, 0);
    normals.push(0, 1, 0);

    // okrąg podstawy
    for (let i = 0; i <= slices; i++)
    {
        let a = (i / slices) * Math.PI * 2;
        let x = Math.cos(a), z = Math.sin(a);
        positions.push(x, -1, z);
        normals.push(x, 0, z); 
    }

    // boki
    for (let i = 1; i <= slices; i++) indices.push(0, i, i + 1);

    // środek podstawy
    let baseCenter = positions.length / 3;
    positions.push(0, -1, 0);
    normals.push(0, -1, 0);

    for (let i = 0; i < slices; i++) indices.push(baseCenter, i + 2, i + 1);

    return { positions: positions, normals: normals, indices: indices };
}

// tworzy cylinder
function createCylinder(slices)
{
    let positions = [];
    let normals = [];
    let indices = [];

    // górny i dolny pierścień
    for (let j = 0; j <= 1; j++)
    {
        let y;
        if (j === 0) y = 1;
        else y = -1;

        for (let i = 0; i <= slices; i++)
        {
            let a = (i / slices) * Math.PI * 2;
            let x = Math.cos(a);
            let z = Math.sin(a);
            positions.push(x, y, z);
            normals.push(x, 0, z);
        }
    }

    // boki
    for (let i = 0; i < slices; i++)
    {
        let a = i;
        let b = i + (slices + 1);
        indices.push(a, b, a + 1);
        indices.push(b, b + 1, a + 1);
    }

    // podstawy (góra/dół)
    let topCenter = positions.length / 3;
    positions.push(0, 1, 0);
    normals.push(0, 1, 0);
    for (let i = 0; i < slices; i++) indices.push(topCenter, i + 1, i);

    let bottomCenter = positions.length / 3;
    positions.push(0, -1, 0);
    normals.push(0, -1, 0);
    for (let i = 0; i < slices; i++) indices.push(bottomCenter, (slices + 1) + i, (slices + 1) + i + 1);

    return { positions: positions, normals: normals, indices: indices };
}

// shader linkowanie i kompilacja
function createProgramFromSources(gl, vsSrc, fsSrc)
{
    let vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    let fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);

    let prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);

    if (!gl.getProgramParameter(prog, gl.LINK_STATUS))
    {
        let err = gl.getProgramInfoLog(prog);
        gl.deleteProgram(prog);
        throw new Error("Program link error:\n" + err);
    }

    return prog;
}

function compileShader(gl, type, src)
{
    let sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);

    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS))
    {
        let err = gl.getShaderInfoLog(sh);
        gl.deleteShader(sh);
        throw new Error("Shader compile error:\n" + err);
    }

    return sh;
}

// shadery atrybuty i zmienne jednorodne
const vertexShaderSource = `
attribute vec3 aPosition;
attribute vec3 aNormal;

uniform mat4 uModel;
uniform mat4 uView;
uniform mat4 uProjection;
uniform mat3 uNormalMatrix;

varying vec3 vPos;
varying vec3 vNorm;

void main()
{
    vec4 worldPos = uModel * vec4(aPosition, 1.0);
    vPos = worldPos.xyz;
    vNorm = normalize(uNormalMatrix * aNormal);

    gl_Position = uProjection * uView * worldPos;
}
`;

const fragmentShaderSource = `
precision mediump float;

uniform vec3 uColor;
uniform vec3 uViewPos;

varying vec3 vPos;
varying vec3 vNorm;

void main()
{
    vec3 lightPos = vec3(5.0, 5.0, 5.0);
    vec3 lightAmbient = vec3(0.25, 0.25, 0.25);
    vec3 lightDiffuse = vec3(0.85, 0.85, 0.85);
    vec3 lightSpecular = vec3(1.0, 1.0, 1.0);

    vec3 N = normalize(vNorm);
    vec3 L = normalize(lightPos - vPos);
    vec3 V = normalize(uViewPos - vPos);
    vec3 R = reflect(-L, N);

    vec3 ambient = lightAmbient * uColor;

    float diff = max(dot(N, L), 0.0);
    vec3 diffuse = lightDiffuse * diff * uColor;

    float shininess = 32.0;
    float spec = pow(max(dot(R, V), 0.0), shininess);
    vec3 specular = lightSpecular * spec * vec3(0.3);

    gl_FragColor = vec4(ambient + diffuse + specular, 1.0);
}
`;


// gl-matrix
const mat4 = glMatrix.mat4;
const mat3 = glMatrix.mat3;
const vec3 = glMatrix.vec3;

// macierze
let M = mat4.create();
let V = mat4.create();
let P = mat4.create();
let N = mat3.create();


let eye = vec3.create();
let center = vec3.fromValues(0, 0, 0);
let up = vec3.fromValues(0, 1, 0);

function degToRad(d) { return d * Math.PI / 180.0; }
