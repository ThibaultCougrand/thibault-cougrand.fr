// =============================================================
// Effet de frappe ("typing effect")
// Affiche les mots un par un dans l'élément #typing, comme si
// quelqu'un les écrivait, puis les efface avant de passer au mot
// suivant (comme sur un vieux terminal).
// =============================================================

const words = [
  "Full Stack",
  "Mobile",
  "Web",
  "Passionné",
  "Curieux & rigoureux",
];
const elem = document.getElementById("typing");
let index = 0,
  displayedCarac = 0,
  onDeleting = false;

// La fonction qui fait avancer l'animation d'un pas.
// Elle s'appelle elle-même via setTimeout : elle tourne donc
// en boucle indéfiniment, mais avec un délai différent à chaque étape.
function tick() {
  const word = words[index];

  // On avance d'un caractère (ou on en retire un si on efface).
  displayedCarac += onDeleting ? -1 : 1;

  // On affiche seulement les `displayedCarac` premiers caractères du mot.
  elem.textContent = word.slice(0, displayedCarac);

  // Délai avant le prochain caractère : plus rapide en effacement.
  let delay = onDeleting ? 45 : 90;

  if (!onDeleting && displayedCarac === word.length) {
    // Mot entièrement écrit : on fait une pause de 1,6 s
    // pour laisser le temps de le lire, puis on passe en mode effacement.
    delay = 1600;
    onDeleting = true;
  } else if (onDeleting && displayedCarac === 0) {
    // Mot entièrement effacé : on repasse en mode écriture et
    // on avance au mot suivant (le modulo `%` permet de revenir
    // au premier mot après le dernier, en boucle infinie).
    onDeleting = false;
    index = (index + 1) % words.length;
    delay = 350;
  }
  setTimeout(tick, delay);
}
tick();

// =============================================================
// Apparition au scroll des éléments reveal + jauges animées
// Les éléments avec la classe `.reveal` deviennent visibles (via la
// classe `visible`, que le CSS utilise pour afficher/animer) dès que
// 15 % d'entre eux entrent dans le viewport.
// =============================================================

// IntersectionObserver : détecte quand un élément entre dans la zone
// visible de l'écran, sans avoir à écouter l'événement "scroll".
const io = new IntersectionObserver(
  (entries) => {
    entries.forEach((e) => {
      if (e.isIntersecting) {
        e.target.classList.add("visible");

        // Si l'élément contient des barres de compétences
        // (`.bar i`), on les remplit une par une avec 120 ms
        // d'écart pour créer un effet en cascade.
        e.target.querySelectorAll(".bar i").forEach((b, i) => {
          setTimeout(() => {
            b.style.width = b.dataset.w;
          }, i * 120);
        });

        // L'animation ne doit se produire qu'une seule fois :
        // on arrête d'observer cet élément.
        io.unobserve(e.target);
      }
    });
  },
  { threshold: 0.15 },
);

// On met sous surveillance tous les éléments `.reveal` de la page.
document.querySelectorAll(".reveal").forEach((n) => io.observe(n));


// Téléchargement du CV en PDF (impression navigateur)
const printBtn = document.getElementById("download-cv");
const originalTitle = document.title;
const pdfTitle = "CV - Thibault Cougrand - Développeur Full Stack";

document.addEventListener("beforeprint", () => {
  document.title = pdfTitle;

});

document.addEventListener("afterprint", () => {
  document.title = originalTitle;
});

if (printBtn) {
  printBtn.addEventListener("click", () => window.print());
}
