// =============================================================================
// CHAMP D'ÉTOILES THREE.JS — étape 1 : les étoiles, rien d'autre
// =============================================================================
//
// PRINCIPE GÉNÉRAL
// ----------------
// Un canvas fixe en fond de page, dans lequel un champ d'étoiles défile
// doucement vers nous : la caméra Three.js avance en permanence dans un
// tunnel d'étoiles, à vitesse constante, indépendamment du scroll.
//
//   1. Les étoiles scintillent (chaque étoile a sa propre phase).
//   2. La caméra avance lentement : les étoiles passent et se recyclent
//      devant elle -> sensation de profondeur infinie, même à l'arrêt.
//   3. Fondu d'entrée de 1.6 s au chargement de la page.
//
// AUCUNE réaction au scroll ici : ni le champ d'étoiles, ni les éléments
// du DOM. C'est la brique de base ; la transition héro -> site viendra
// s'ajouter dans une étape suivante.
//
// DÉPENDANCE
// ----------
// Three.js (r169) est copié en local dans js/vendor/ : le CV fonctionne sans
// connexion réseau et sans CDN. C'est un module ES : la page doit être servie
// via http(s) (pas de file://).
// =============================================================================
import * as THREE from './vendor/three.module.js';

(function () {
  // ---------------------------------------------------------------------------
  // 1. GARDES-FOUS : on ne lance rien si le canvas est absent ou si WebGL échoue
  // ---------------------------------------------------------------------------
  const canvas = document.getElementById('bg3d');
  if (!canvas) return;

  // Utilisateurs sensibles au mouvement : champ d'étoiles figé, pas d'animation.
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let renderer; // l'objet qui dessine la scène dans le canvas
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,                      // on dessine dans NOTRE canvas, pas un nouveau
      alpha: true,                 // fond transparent : le navy du body reste visible
      antialias: false,            // inutile pour des points, économise du GPU
      powerPreference: 'high-performance',
    });
  } catch (e) {
    canvas.remove(); // pas de WebGL : on supprime le canvas, le site reste normal
    return;
  }

  // ---------------------------------------------------------------------------
  // 2. CONSTANTES DE LA SCÈNE 3D
  // ---------------------------------------------------------------------------
  const TUNNEL = 600;      // longueur du "tunnel" d'étoiles (unités Three.js)
  const CAM_START = 8;     // position z de départ de la caméra
  const DRIFT_SPEED = 1;   // vitesse d'avance permanente de la caméra (unités/s)

  // Sur mobile (petit écran) : moitié moins d'étoiles pour garder 60 fps.
  const isMobile = Math.min(window.innerWidth, window.innerHeight) < 700;
  const COUNT = isMobile ? 2200 : 5200;

  //devicePixelRatio : netteté sur écrans Retina, plafonnée à 2 pour la perf.
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0); // fond transparent (alpha 0)

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 900);
  // Par défaut la caméra regarde vers -z ; on la retourne vers +z pour
  // "avancer" dans le champ d'étoiles qui s'étend de 0 à +600.
  camera.rotation.y = Math.PI;

  // ---------------------------------------------------------------------------
  // 3. UNIFORMS : variables partagées entre le JS et les shaders (GPU).
  //    On les met à jour à chaque frame, le GPU recalcule l'image avec.
  // ---------------------------------------------------------------------------
  const u = {
    uTime: { value: 0 },        // temps en secondes (scintillement des étoiles)
    uCamZ: { value: CAM_START },// position z de la caméra (avance avec le temps)
    uOpacity: { value: 0 },     // opacité globale du champ (fondu d'entrée)
    uLength: { value: TUNNEL }, // longueur du tunnel (pour le wrap des étoiles)
    uPixelRatio: { value: renderer.getPixelRatio() },
  };

  // Palette reprise de la direction artistique du site (variables CSS :root) :
  // cyan #38bdf8, violet #a78bfa, vert #34d399, blanc cassé #e6edf7.
  // "w" = poids : probabilité qu'une étoile prenne cette couleur.
  const PALETTE = [
    { c: new THREE.Color('#38bdf8'), w: 0.38 },
    { c: new THREE.Color('#a78bfa'), w: 0.3 },
    { c: new THREE.Color('#34d399'), w: 0.18 },
    { c: new THREE.Color('#e6edf7'), w: 0.14 },
  ];
  function pickColor() {
    let r = Math.random(); // tirage pondéré : r tombe dans la tranche d'une couleur
    for (const p of PALETTE) {
      if ((r -= p.w) <= 0) return p.c;
    }
    return PALETTE[0].c;
  }

  // Interpolation douce entre a et b (0 en dessous de a, 1 au-dessus de b,
  // courbe en S entre les deux). Version JS de smoothstep() en GLSL.
  function smoothstep(a, b, x) {
    const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
    return t * t * (3 - 2 * t);
  }

  // ---------------------------------------------------------------------------
  // 4. GÉOMÉTRIE : COUNT étoiles placées au hasard dans un cylindre creux.
  //    - rayon >= 2.5 : aucune étoile au centre, la caméra ne la traverse pas
  //    - pow(rand, 1.4) : densité d'étoiles plus forte près des parois
  //    Les données sont stockées dans des typed arrays (format brut attendu
  //    par le GPU) puis envoyées via BufferGeometry + BufferAttribute.
  // ---------------------------------------------------------------------------
  const positions = new Float32Array(COUNT * 3); // x, y, z de chaque étoile
  const colors = new Float32Array(COUNT * 3);    // r, g, b de chaque étoile
  const sizes = new Float32Array(COUNT);         // taille de base de chaque étoile
  const seeds = new Float32Array(COUNT);         // grise aléatoire (désynchronise les scintillements)

  for (let i = 0; i < COUNT; i++) {
    // Position : angle aléatoire autour de l'axe z, rayon entre 2.5 et ~19.5
    const a = Math.random() * Math.PI * 2;
    const r = 2.5 + Math.pow(Math.random(), 1.4) * 17;
    positions[i * 3] = Math.cos(a) * r;
    positions[i * 3 + 1] = Math.sin(a) * r;
    positions[i * 3 + 2] = Math.random() * TUNNEL; // réparties sur toute la profondeur

    const c = pickColor();
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;

    sizes[i] = 0.6 + Math.random() * 1.7;
    if (Math.random() < 0.06) sizes[i] *= 2.2; // 6 % d'étoiles plus grosses, pour la profondeur
    seeds[i] = Math.random();
  }

  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  starGeo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  starGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  starGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

  // ---------------------------------------------------------------------------
  // 5. SHADERS (programmes exécutés sur le GPU pour chaque étoile).
  //    - vertex shader   : positionne chaque étoile à l'écran (une fois/étoile)
  //    - fragment shader : dessine le disque lumineux de chaque étoile
  // ---------------------------------------------------------------------------
  const starMat = new THREE.ShaderMaterial({
    uniforms: u,
    transparent: true,          // nécessaire pour l'opacité du fragment
    depthWrite: false,          // les étoiles ne masquent pas ce qui est derrière
    blending: THREE.AdditiveBlending, // les lumières s'ADDITIONNENT : effet néon/galaxie
    vertexShader: `
      uniform float uTime;
      uniform float uCamZ;
      uniform float uLength;
      uniform float uPixelRatio;
      attribute float aSize;
      attribute float aSeed;
      attribute vec3 aColor;
      varying vec3 vColor;   // -> transmis au fragment shader
      varying float vAlpha;

      // La caméra avance sans fin ; sans recyclage, les étoiles finiraient
      // derrière elle. Ce "wrap" les repositionne DEVANT la caméra :
      // l'étoile passée derrière réapparaît au bout du tunnel -> profondeur infinie.
      // mod() renvoie toujours un résultat positif : z dans [uCamZ, uCamZ + uLength]
      vec3 wrapZ(vec3 p) {
        p.z = uCamZ + mod(p.z - uCamZ, uLength);
        return p;
      }

      void main() {
        vec3 p = wrapZ(position);
        // modelViewMatrix = position de l'étoile relative à la caméra
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float dist = -mv.z; // distance caméra -> étoile (toujours positif devant)

        // Scintillement : onde sinusoïdale, désynchronisée par aSeed
        float twinkle = 0.7 + 0.3 * sin(uTime * (0.6 + aSeed * 1.8) + aSeed * 43.0);

        // Taille projetée : inversement proportionnelle à la distance
        // (perspective : une étoile proche = grosse, loin = minuscule)
        float size = aSize * uPixelRatio * (150.0 / dist);
        gl_PointSize = clamp(size, 1.0, 48.0);

        // Fondu près de la caméra : évite que les étoiles qui "traversent"
        // l'objectif apparaissent brutalement
        float nearFade = smoothstep(1.5, 9.0, dist);
        // Fondu au fond du tunnel : les étoiles lointaines s'éteignent
        // dans la brume -> sensation de profondeur
        float farFade = 1.0 - smoothstep(uLength * 0.5, uLength * 0.95, dist);

        vAlpha = twinkle * nearFade * farFade;
        vColor = aColor;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform float uOpacity;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        // gl_PointCoord : coordonnées dans le carré du point (0..1).
        // d = distance au centre -> disque flou (halo) plutôt que carré brut.
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.05, d);
        a *= a;                       // halo plus concentré au centre
        gl_FragColor = vec4(vColor, a * vAlpha * uOpacity);
      }`,
  });

  scene.add(new THREE.Points(starGeo, starMat));

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false); // false : le CSS gère déjà la taille du canvas
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    u.uPixelRatio.value = renderer.getPixelRatio();
  }
  window.addEventListener('resize', resize);
  resize();

  // ---------------------------------------------------------------------------
  // 6. CAS "MOUVEMENT RÉDUIT" : un seul rendu, figé, discret. Pas de boucle.
  // ---------------------------------------------------------------------------
  if (reduced) {
    u.uOpacity.value = 0.35;
    camera.position.z = CAM_START;
    renderer.render(scene, camera);
    window.addEventListener('resize', () => renderer.render(scene, camera));
    return;
  }

  // ---------------------------------------------------------------------------
  // 7. BOUCLE D'ANIMATION (appelée ~60 fois/seconde par le navigateur)
  // ---------------------------------------------------------------------------
  const clock = new THREE.Clock(); // horloge Three.js : temps écoulé en secondes

  function frame() {
    const t = clock.getElapsedTime();

    // Temps (scintillement) et avance permanente de la caméra dans le tunnel
    u.uTime.value = t;
    u.uCamZ.value = CAM_START + t * DRIFT_SPEED;
    // La caméra DOIT suivre uCamZ : le wrap du vertex shader replace les
    // étoiles dans [uCamZ, uCamZ + uLength]. Si la caméra reste en arrière,
    // la distance caméra-étoile augmente à l'infini et le champ s'éteint
    // progressivement dans le fondu du fond (farFade).
    camera.position.z = u.uCamZ.value;

    // Opacité globale du champ : fondu d'entrée de 1.6 s au chargement,
    // puis luminosité constante (0.85).
    const introFade = smoothstep(0, 1, Math.min(t / 1.6, 1));
    u.uOpacity.value = 0.85 * introFade;

    renderer.render(scene, camera);
    requestAnimationFrame(frame); // rappelle frame() à la prochaine frame
  }
  requestAnimationFrame(frame);
})();
