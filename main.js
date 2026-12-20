function activateOption(i) {
    if (i === 0) startHost(false);
    else if (i === 1) startHost(true);
    else if (i === 2) joinMenu();
    else state = ["", "", "", "How to play", "Credits"][i];
}

let lastFrame = performance.now();
function gameLoop() {
    const frameStart = performance.now();
    deltaTime = Math.min((frameStart - lastFrame) / 1000, 0.1);
    lastFrame = frameStart;
    screenSpace(ctx);

    if (state === "Menu") {
        drawMenu(selectedOption, options);

        if (pressed.has('ArrowUp')) selectedOption--;
        else if (pressed.has('ArrowDown')) selectedOption++;
        else if (pressed.has('Enter')) activateOption(selectedOption);

        // souris : survol = sélection, clic = validation
        menuRects.forEach((r, i) => {
            if (mouseX >= r.x && mouseX <= r.x + r.w && mouseY >= r.y && mouseY <= r.y + r.h) {
                selectedOption = i;
                if (click) { click = null; activateOption(i); }
            }
        });

        selectedOption = max(0, min(options.length - 1, selectedOption));
    }

    else if (state === "How to play") {
        if (drawHowToPlay()) state = "Menu"; // ←/→ ou boutons : pages ; Entrée / Échap / « Menu » : retour
    }

    else if (state === "Credits") {
        drawCredits();

        if (pressed.has('Enter') || click) { state = "Menu"; click = null; }
    }

    else if (state === "Setup") {
        drawSetup();
    }

    else if (state === "Game") {
        drawBattle(deltaTime);
    }

    if (pressed.has("m")) Sound.toggleMute(); // M : son coupé / activé, partout
    radarAngle += Math.PI / 100;
    click = null;
    pressed.clear();

    if (running) {
        requestAnimationFrame(gameLoop);
    }

}

gameLoop();
