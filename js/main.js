// Typing effect
const words = ["Full Stack", "Mobile", "Web", "Passionné", "Curieux & rigoureux"];
const el = document.getElementById("typing");
let w = 0, c = 0, deleting = false;

function tick() {
    const word = words[w];

    c += deleting ? -1 : 1;
    el.textContent = word.slice(0, c);
    let delay = deleting ? 45 : 90;
    if (!deleting && c === word.length) { delay = 1600; deleting = true; }
    else if (deleting && c === 0) { deleting = false; w = (w + 1) % words.length; delay = 350; }
    setTimeout(tick, delay);
}
tick();