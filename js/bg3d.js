// =============================================================================
// TRANSITION THREE.JS — du héro vers la profondeur du site
// =============================================================================
//
// PRINCIPE GÉNÉRAL
// ----------------
// Le héro est épinglé (position: sticky) dans une zone de scroll de 180vh
// (div.intro). Pendant qu'on scrolle dans cette zone :
//
//   1. Le contenu du héro GROSSIT (scale 1 -> ~2.2), se floute et s'efface :
//      impression qu'il sort de l'écran vers nous, comme si on le traversait.
//   2. En arrière-plan, un champ d'étoiles défile doucement vers nous
//      (la caméra Three.js avance dans un tunnel d'étoiles).
//   3. La suite du site (main) apparaît LOIN (scale 0.45, légèrement
//      transparente) puis grossit pendant qu'on "vole" vers elle, jusqu'à
//      prendre exactement tout l'écran.
//   4. Une fois l'écran rempli (fin de la zone d'intro), tous les styles
//      inline sont retirés : navigation 100 % classique pour le reste.
//
// La transition est entièrement pilotée par la position de scroll : elle se
// rejoue en sens inverse si on remonte, et elle se fige si on arrête de
// scroller. Aucun scroll-jacking.
//
// DÉPENDANCE
// ----------
// Three.js (r169) est copié en local dans js/vendor/ : le CV fonctionne sans
// connexion réseau et sans CDN. C'est un module ES : la page doit être servie
// via http(s) (pas de file://).
// =============================================================================
import * as THREE from "./vendor/three.module.js";

(function () {
  // ---------------------------------------------------------------------------
  // 1. GARDES-FOUS : on ne lance rien si le canvas est absent ou si WebGL échoue
  // ---------------------------------------------------------------------------
  const canvas = document.getElementById("bg3d");
  if (!canvas) return;

  // Utilisateurs sensibles au mouvement : champ d'étoiles figé, pas d'animation.
  // Le CSS désactive aussi l'épinglage du héro dans ce cas (@media reduced-motion).
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let renderer; // l'objet qui dessine la scène dans le canvas
  try {
    renderer = new THREE.WebGLRenderer({
      canvas, // on dessine dans NOTRE canvas, pas un nouveau
      alpha: true, // fond transparent : le navy du body reste visible
      antialias: false, // inutile pour des points, économise du GPU
      powerPreference: "high-performance",
    });
  } catch (e) {
    canvas.remove(); // pas de WebGL : on supprime le canvas, le site reste normal
    return;
  }

  // ---------------------------------------------------------------------------
  // 2. CONSTANTES DE LA SCÈNE 3D
  // ---------------------------------------------------------------------------
  const TUNNEL = 600; // longueur du "tunnel" d'étoiles (unités Three.js)
  const CAM_START = 8; // position z de départ de la caméra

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
    uTime: { value: 0 }, // temps en secondes (scintillement des étoiles)
    uCamZ: { value: CAM_START }, // position z de la caméra (avance avec le scroll)
    uOpacity: { value: 0 }, // opacité globale du champ (fondu d'intro + repos)
    uLength: { value: TUNNEL }, // longueur du tunnel (pour le wrap des étoiles)
    uPixelRatio: { value: renderer.getPixelRatio() },
  };

  // Palette reprise de la direction artistique du site (variables CSS :root) :
  // cyan #38bdf8, violet #a78bfa, vert #34d399, blanc cassé #e6edf7.
  // "w" = poids : probabilité qu'une étoile prenne cette couleur.
  const PALETTE = [
    { c: new THREE.Color("#38bdf8"), w: 0.38 },
    { c: new THREE.Color("#a78bfa"), w: 0.3 },
    { c: new THREE.Color("#34d399"), w: 0.18 },
    { c: new THREE.Color("#e6edf7"), w: 0.14 },
  ];
  function pickColor() {
    let r = Math.random(); // tirage pondéré : r tombe dans la tranche d'une couleur
    for (const p of PALETTE) {
      if ((r -= p.w) <= 0) return p.c;
    }
    return PALETTE[0].c;
  }

  // ---------------------------------------------------------------------------
  // 4. GÉOMÉTRIE : COUNT étoiles placées au hasard dans un cylindre creux.
  //    - rayon >= 2.5 : aucune étoile au centre, la caméra ne la traverse pas
  //    - pow(rand, 1.4) : densité d'étoiles plus forte près des parois
  //    Les données sont stockées dans des typed arrays (format brut attendu
  //    par le GPU) puis envoyées via BufferGeometry + BufferAttribute.
  // ---------------------------------------------------------------------------
  const positions = new Float32Array(COUNT * 3); // x, y, z de chaque étoile
  const colors = new Float32Array(COUNT * 3); // r, g, b de chaque étoile
  const sizes = new Float32Array(COUNT); // taille de base de chaque étoile
  const seeds = new Float32Array(COUNT); // grise aléatoire (désynchronise les scintillements)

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
  starGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  starGeo.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
  starGeo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
  starGeo.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));

  // ---------------------------------------------------------------------------
  // 5. SHADERS (programmes exécutés sur le GPU pour chaque étoile).
  //    - vertex shader   : positionne chaque étoile à l'écran (une fois/étoile)
  //    - fragment shader : dessine le disque lumineux de chaque étoile
  // ---------------------------------------------------------------------------
  const starMat = new THREE.ShaderMaterial({
    uniforms: u,
    transparent: true, // nécessaire pour l'opacité du fragment
    depthWrite: false, // les étoiles ne masquent pas ce qui est derrière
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

  // ---------------------------------------------------------------------------
  // 6. ÉLÉMENTS DOM PILOTÉS PAR LA TRANSITION
  // ---------------------------------------------------------------------------
  const intro = document.querySelector(".intro"); // zone de scroll (180vh)
  const heroContent = document.querySelector(".hero-content"); // contenu du héro
  const hint = document.querySelector(".scroll-hint"); // "Découvrir"
  const main = document.querySelector("main"); // la suite du site

  // Pré-promotion de `main` en layer composité : sans cela, la première frame
  // de la transition déclenche la rasterisation de toute la page d'un coup
  // (à-coup visible au démarrage de l'animation, surtout sur mobile).
  // Retiré dans clearIntroStyles une fois la transition terminée.
  if (main) main.style.willChange = "transform, opacity";

  // Interpolation douce entre a et b (0 en dessous de a, 1 au-dessus de b,
  // courbe en S entre les deux). Version JS de smoothstep() en GLSL.
  function smoothstep(a, b, x) {
    const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
    return t * t * (3 - 2 * t);
  }

  // ---------------------------------------------------------------------------
  // 7. CHORÉGRAPHIE DE LA TRANSITION (valeurs à ajuster pour "tuner" l'effet)
  //    P = progression du scroll dans la zone d'intro : 0 (haut du héro) -> 1
  //    (le site remplit l'écran, fin de .intro).
  // ---------------------------------------------------------------------------
  const HERO = {
    growEnd: 0.8, // P auquel le héro atteint sa taille maximale
    growAmount: 1.2, // amplitude : scale final = 1 + growAmount (~2.2x)
    fadeStart: isMobile ? 0.1 : 0.3, // P de début du fondu du héro
    fadeEnd: isMobile ? 0.3 : 0.75, // P auquel le héro est totalement invisible
    blurMax: isMobile ? 0 : 8,
  };
  const SITE = {
    start: 0.44, // P d'apparition du site (= quand son bord atteint le bas
    //  de l'écran : 180vh - 100vh = 80vh de scroll / 180vh)
    scaleFrom: 0.45, // taille du site à son apparition : vu "de loin"
    opacityFrom: 0.55, // opacité de départ : léger voile, il se "rapproche" en s'éclaircissant
  };
  const CAM_SPEED = 160; // vitesse d'avancée de la caméra par unité de progression

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false); // false : le CSS gère déjà la taille du canvas
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    u.uPixelRatio.value = renderer.getPixelRatio();
  }
  window.addEventListener("resize", resize);
  resize();

  // ---------------------------------------------------------------------------
  // 8. PARALLAXE SOURIS (desktop uniquement) : la caméra s'oriente légèrement
  //    vers le curseur. "cur" suit "mouse" avec un lissage (lerp) pour éviter
  //    les à-coups.
  // ---------------------------------------------------------------------------
  const mouse = { x: 0, y: 0 };
  const cur = { x: 0, y: 0 };
  if (!isMobile) {
    window.addEventListener("pointermove", (e) => {
      // normalisé : -1 (bord gauche/haut) -> +1 (bord droit/bas)
      mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
      mouse.y = (e.clientY / window.innerHeight) * 2 - 1;
    });
  }

  // ---------------------------------------------------------------------------
  // 9. PROGRESSION DU SCROLL
  //    P = scrollY / hauteur de .intro. Repères :
  //    P = 0    : haut de page, héro plein écran
  //    P = 0.44 : le haut du site atteint le bas de l'écran
  //    P = 1    : le haut du site atteint le HAUT de l'écran -> transition finie
  // ---------------------------------------------------------------------------
  function progress() {
    const introH = intro ? intro.offsetHeight : window.innerHeight;
    return Math.min(Math.max(window.scrollY / introH, 0), 1.05);
  }

  // Les styles de transition sont appliqués en inline. Une fois P > 1 on les
  // RETIRE : scale = 1 à ce moment, donc aucun saut visuel, et le site repasse
  // en navigation 100 % classique. "cleared" évite de refaire le travail à
  // chaque frame. Avant impression, on nettoie aussi (le héro est masqué en
  // print, autant repartir d'un DOM propre).
  let cleared = false;
  function clearIntroStyles() {
    if (heroContent) {
      heroContent.style.opacity = "";
      heroContent.style.transform = "";
      heroContent.style.filter = "";
    }
    if (hint) hint.style.opacity = "";
    if (main) {
      main.style.transform = "";
      main.style.opacity = "";
      main.style.willChange = "";
    }
    cleared = true;
  }
  window.addEventListener("beforeprint", clearIntroStyles);

  function applyIntroStyles(P) {
    if (P >= 1.02) {
      if (!cleared) clearIntroStyles();
      return;
    }
    cleared = false;

    // --- Le héro GROSSIT et sort de l'écran vers nous -------------------------
    if (heroContent) {
      // easeOutQuad : départ rapide puis décélération -> impression d'élan
      const g = 1 - Math.pow(1 - Math.min(P / HERO.growEnd, 1), 2);
      const scale = 1 + HERO.growAmount * g;
      heroContent.style.transform = `scale(${scale.toFixed(4)})`;
      // Fondu : commence à fadeStart, terminé à fadeEnd
      heroContent.style.opacity = String(
        1 - smoothstep(HERO.fadeStart, HERO.fadeEnd, P),
      );
      // Flou progressif : le héro passe "hors focus" en sortant de l'écran
      heroContent.style.filter =
        P > 0.01 && HERO.blurMax > 0
          ? `blur(${(HERO.blurMax * P).toFixed(1)}px)`
          : "";
    }

    // --- "Découvrir" s'efface dès les premiers pixels de scroll ---------------
    if (hint) {
      hint.style.opacity = String(1 - smoothstep(0.03, 0.18, P));
    }

    // --- La suite du site arrive du fond et grandit jusqu'à remplir l'écran ---
    if (main) {
      const e = smoothstep(SITE.start, 1, P); // 0 -> 1 pendant l'approche
      const scale = SITE.scaleFrom + (1 - SITE.scaleFrom) * e;
      main.style.transform = `scale(${scale.toFixed(4)})`;
      // Plus on s'approche, plus le site devient net/opaque
      main.style.opacity = String(
        SITE.opacityFrom + (1 - SITE.opacityFrom) * e,
      );
    }
  }

  // ---------------------------------------------------------------------------
  // 10. CAS "MOUVEMENT RÉDUIT" : un seul rendu, figé, discret. Pas de boucle.
  // ---------------------------------------------------------------------------
  if (reduced) {
    u.uOpacity.value = 0.35;
    camera.position.z = CAM_START;
    renderer.render(scene, camera);
    window.addEventListener("resize", () => renderer.render(scene, camera));
    return;
  }

  // ---------------------------------------------------------------------------
  // 11. BOUCLE D'ANIMATION (appelée ~60 fois/seconde par le navigateur)
  // ---------------------------------------------------------------------------
  const clock = new THREE.Clock(); // horloge Three.js : temps écoulé en secondes
  // Progression lissée (voir frame()) : null tant que non initialisée.
  let smoothP = null;

  function frame() {
    const dt = clock.getDelta();
    const t = clock.getElapsedTime();
    const P = progress();

    // Lissage de la progression : sur mobile le défilement est géré par le
    // thread de compositing, et scrollY arrive donc par à-coups dans la boucle
    // rAF. On interpole vers la valeur cible avec une constante de temps
    // indépendante du framerate : le mouvement reste continu même si les
    // échantillons de scroll sautent (le choix de l'utilisateur reste respecté :
    // si le scroll s'arrête, la valeur converge et se fige).
    if (smoothP === null) smoothP = P;
    smoothP += (P - smoothP) * (1 - Math.exp(-14 * dt));

    // Position caméra : avance lente permanente (t * 0.5, même à l'arrêt ça vit)
    // + avance liée au scroll (jusqu'à 2 unités de progression, ensuite figée)
    u.uTime.value = t;
    u.uCamZ.value = CAM_START + Math.min(smoothP, 2) * CAM_SPEED + t * 0.5;

    // Opacité globale du champ :
    //   - fondu d'entrée de 1.6 s au chargement de la page
    //   - lumineux dans le héro, puis atténué (voile d'étoiles discret) une fois
    //     la transition passée, pour ne jamais gêner la lecture
    const introFade = smoothstep(0, 1, Math.min(t / 1.6, 1));
    u.uOpacity.value =
      (0.85 - 0.5 * smoothstep(0.55, 1.1, smoothP)) * introFade;

    // Lissage de la parallaxe souris puis orientation de la caméra
    cur.x += (mouse.x - cur.x) * 0.04;
    cur.y += (mouse.y - cur.y) * 0.04;
    camera.position.z = u.uCamZ.value;
    camera.rotation.y = Math.PI + cur.x * 0.08; // +PI : regarder vers +z
    camera.rotation.x = cur.y * 0.06;
    camera.updateProjectionMatrix();

    // Héro qui grossit + site qui arrive du fond, selon la progression
    applyIntroStyles(smoothP);

    renderer.render(scene, camera);
    requestAnimationFrame(frame); // rappelle frame() à la prochaine frame
  }
  requestAnimationFrame(frame);
})();
