# PezzettinoLike - Piano di Sviluppo

## Concept
Gioco browser-based mobile, roguelike con combattimento souls-like.
I personaggi sono quadratini ("pezzettini"): ogni potenziamento aggiunge un quadratino al corpo,
cambiando le capacita' del personaggio. Focus su animazioni fluide.

---

## DOMANDE APERTE (da confermare)

### 1. Come si attaccano i quadratini?
**Proposta: Griglia adiacente (stile Pezzettino/Tetromino)**
- I quadratini si attaccano ai lati (su, giu, sx, dx) del corpo esistente
- La FORMA risultante determina le abilita' disponibili
- Esempio: 3 quadratini in linea orizzontale = attacco largo; a L = attacco + scudo
- Alternativa A: posizionamento libero (piu' creativo ma piu' difficile da bilanciare)
- Alternativa B: slot predefiniti tipo equipaggiamento (piu' semplice ma meno originale)

### 2. Sistema di danno
**Proposta: Perdi quadratini quando vieni colpito**
- Il danno rimuove quadratini dal corpo (partendo dall'ultimo aggiunto o dal lato colpito)
- Perdi le abilita' associate a quel quadratino/forma
- I quadratini caduti restano a terra per qualche secondo e puoi raccoglierli
- Morte quando perdi l'ultimo quadratino (il core)
- Questo crea tensione souls-like: ogni errore ha un costo reale e tangibile
- Alternativa: HP separati dai quadratini (meno originale ma piu' prevedibile)

### 3. Meccaniche di combattimento
**Proposta: Dodge + Stamina come base, con parry opzionale**
- Stamina: si consuma con attacchi, schivate, parry. Si rigenera quando non agisci
- Dodge roll: i-frames durante la schivata (fondamentale souls-like)
- Attacco leggero / pesante
- Parry: finestra di timing stretta, se riesce il nemico e' stordito
- La FORMA del personaggio influenza:
  - Velocita' di movimento (piu' quadratini = piu' lento)
  - Range e tipo di attacco
  - Dimensione della hitbox (piu' grande = piu' facile da colpire)
  - Pattern della schivata

### 4. Progressione roguelike
**Proposta: Run-based con meta-progressione leggera**
- Ogni run: parti con 1 quadratino, esplori stanze procedurali
- Trovi nuovi quadratini (con proprieta' diverse: fuoco, ghiaccio, veleno, ecc.)
- Boss a fine piano
- Alla morte: perdi tutto MA sblocchi nuovi tipi di quadratini nel pool
- Valuta tra le run per comprare starting bonus minori

---

## ARCHITETTURA TECNICA

### Tech Stack
- **Engine**: Nessun framework pesante. Canvas 2D puro (HTML5 Canvas)
  - Ideale per quadratini/forme geometriche
  - Performance eccellente su mobile
  - Controllo totale sulle animazioni
  - Alternativa considerata: PixiJS (piu' feature ma overhead per questo stile)
- **Linguaggio**: TypeScript
- **Build**: Vite (fast dev server, hot reload, build ottimizzato)
- **Audio**: Web Audio API (effetti) + Howler.js (musica/gestione)
- **Input**: Touch events nativi + pointer events per supporto mouse
- **State management**: Pattern ECS leggero (Entity-Component-System) custom
- **Nessun backend**: tutto client-side, salvataggi in localStorage

### Struttura del Progetto
```
src/
  core/
    game.ts              # Game loop principale (fixed timestep)
    input.ts             # Gestione input touch/mouse/keyboard
    renderer.ts          # Canvas 2D rendering pipeline
    camera.ts            # Camera follow + shake effects
    audio.ts             # Audio manager
  ecs/
    entity.ts            # Base entity
    component.ts         # Base component
    system.ts            # Base system
    world.ts             # ECS world manager
  components/
    transform.ts         # Posizione, rotazione, scala
    velocity.ts          # Movimento
    pezzettino-body.ts   # Corpo del personaggio (griglia di quadratini)
    combat-stats.ts      # Stamina, stato combattimento
    health.ts            # Vita (basata sui quadratini)
    ai.ts                # Comportamento nemici
    hitbox.ts            # Collisioni per combattimento
    animation.ts         # Stato animazione corrente
    loot.ts              # Drop dei nemici
  systems/
    movement.ts          # Aggiorna posizioni
    combat.ts            # Gestisce attacchi, danni, parry
    pezzettino.ts        # Gestisce aggiunta/rimozione quadratini
    collision.ts         # Rilevamento collisioni
    ai.ts                # Aggiorna comportamento nemici
    animation.ts         # Aggiorna animazioni
    render.ts            # Disegna tutto su canvas
    camera.ts            # Aggiorna camera
    stamina.ts           # Rigenera stamina
    particle.ts          # Sistema particelle
    input.ts             # Processa input -> azioni
  entities/
    player.ts            # Factory per creare il player
    enemies/             # Factory per tipi di nemici
    items/               # Quadratini raccoglibili, pozioni
  animation/
    animator.ts          # State machine per animazioni
    tweens.ts            # Sistema di tweening
    easing.ts            # Funzioni easing
    effects.ts           # Screenshake, flash, slowmo
    particle-emitter.ts  # Emettitore particelle
  dungeon/
    generator.ts         # Generazione procedurale stanze
    room.ts              # Stanza singola
    tilemap.ts           # Mappa tiles della stanza
    door.ts              # Connessioni tra stanze
  ui/
    hud.ts               # HUD in-game (stamina, quadratini)
    menu.ts              # Menu principale
    touch-controls.ts    # Joystick virtuale + bottoni azione
    minimap.ts           # Minimappa
    inventory.ts         # Visualizzazione quadratini raccolti
  data/
    enemy-patterns.ts    # Pattern di attacco nemici
    pezzettino-types.ts  # Tipi di quadratini e proprieta'
    room-templates.ts    # Template per generazione stanze
  utils/
    math.ts              # Utility matematiche
    pool.ts              # Object pooling per performance
    random.ts            # PRNG seedable
    storage.ts           # localStorage wrapper
index.html
main.ts                  # Entry point
style.css                # CSS minimale, fullscreen canvas
```

---

## SISTEMA ANIMAZIONI (focus principale)

### Filosofia
I quadratini DEVONO sentirsi "vivi". Anche se sono forme semplici, le animazioni
devono comunicare peso, impatto e fluidita'.

### Animazioni Core del Personaggio
1. **Idle**: leggero "breathing" - i quadratini si espandono/contraggono leggermente (~2% scala, sinusoidale)
2. **Movimento**: bounce verticale ciclico, leggero tilt nella direzione di movimento
3. **Attacco leggero**: il corpo si "carica" (squash) e poi si estende (stretch) verso il nemico. Anticipazione -> Azione -> Recovery
4. **Attacco pesante**: carica piu' lunga, tutto il corpo ruota, i quadratini si "separano" leggermente durante lo swing
5. **Dodge roll**: il corpo si appiattisce e scivola, i quadratini si comprimono nella direzione del roll, trail di afterimage
6. **Parry**: flash bianco istantaneo, onda d'urto circolare
7. **Colpito**: screenshake, flash rosso, il quadratino colpito si stacca con rotazione e rimbalza a terra
8. **Morte**: tutti i quadratini si separano ed esplodono in direzioni diverse con gravita'

### Animazioni Nemici
- Ogni nemico ha "telegraph" visivi CHIARI prima degli attacchi (fondamentale per souls-like)
- Carica visibile: il nemico si contrae, diventa piu' luminoso, trema
- Wind-up differente per ogni tipo di attacco
- Recupero post-attacco visibile (finestra di punizione)

### Effetti Particelle
- Polvere quando il personaggio atterra dopo un salto/dodge
- Scintille all'impatto di un attacco
- Trail colorato durante il dodge
- Particelle elementali per quadratini speciali (fuoco, ghiaccio)
- Hit-stop (freeze frame di 2-3 frame) all'impatto per dare peso

### Tecniche di Animazione
- **Squash & Stretch**: principio fondamentale, applicato a tutte le azioni
- **Anticipation**: ogni azione ha un frame di "preparazione"
- **Hit-stop**: pausa di 50-80ms quando un colpo connette
- **Screen shake**: proporzionale al danno
- **Slow motion**: 0.3x speed per 200ms su parry riuscito o colpo critico
- **Afterimages**: copie semi-trasparenti che seguono il personaggio durante il dodge
- **Tweening**: tutte le transizioni usano easing functions (ease-out per impatti, ease-in-out per movimenti)

---

## SISTEMA PEZZETTINO (meccanica core)

### Il Quadratino Base
- Dimensione: 16x16 pixel logici
- Ogni quadratino ha:
  - Tipo (normale, fuoco, ghiaccio, veleno, elettrico, pietra)
  - Colore (determinato dal tipo)
  - Bonus stat passivo
  - Abilita' attiva (se la forma lo permette)

### Forme e Abilita'
La disposizione dei quadratini determina cosa puoi fare:

```
Esempi (X = quadratino, O = core):

[O]           1 pezzo: attacco base, dodge veloce

[X][O]        2 pezzi linea H: attacco piu' largo

[X]
[O]           2 pezzi linea V: attacco verso l'alto (anti-aereo)

[X][O]
   [X]        3 pezzi a L: attacco + parata laterale

[X]
[O]
[X]           3 pezzi linea V: lancia/thrust attack

[X][O][X]     3 pezzi linea H: attacco ampio a spazzata

[X]
[X][O][X]     4 pezzi a T: attacco a 360 gradi

[X][O]
[X][X]        4 pezzi quadrato: difesa alta, attacco lento ma potente
```

### Trade-off
- Piu' quadratini = piu' abilita' e danno MA:
  - Hitbox piu' grande (piu' facile essere colpiti)
  - Movimento piu' lento
  - Stamina si consuma piu' velocemente
  - Dodge meno agile
- Giocatore deve bilanciare: potenza vs agilita'

---

## COMBATTIMENTO DETTAGLIATO

### Stats
- **Stamina**: 100 base. Attacco leggero costa 15, pesante 30, dodge 25, parry 10. Regen: 20/sec (0 durante azioni)
- **Velocita'**: base 200px/sec, -10% per ogni quadratino aggiuntivo
- **Danno base**: 10 per quadratino che partecipa all'attacco
- **i-frames dodge**: 300ms di invulnerabilita'
- **Parry window**: 150ms (impegnativo ma rewarding)

### Pattern Nemici (Souls-like)
Ogni nemico ha un set di attacchi con:
1. **Telegraph** (300-800ms): segnale visivo dell'attacco in arrivo
2. **Wind-up** (100-300ms): animazione di carica
3. **Active frames** (100-400ms): hitbox attiva
4. **Recovery** (300-600ms): finestra per punire

I tempi variano per difficolta' - nemici avanzati hanno telegraph piu' corti.

### Tipi di Nemici Base
1. **Slime (1 quadratino)**: lento, attacco semplice, telegraph lungo. Tutorial enemy
2. **Guard (2 quadratini, linea)**: attacco in avanti, puo' parare
3. **Spinner (4 quadratini, T)**: attacco rotante a 360, telegrafato da rotazione
4. **Tank (4 quadratini, quadrato)**: lento, corazzato, attacco devastante ma recovery lungo
5. **Boss: Costruttore**: un nemico che raccoglie quadratini durante il fight, diventando piu' forte

---

## GENERAZIONE PROCEDURALE

### Struttura Dungeon
- Ogni floor: 8-15 stanze connesse
- Tipi di stanze: combattimento, tesoro, negozio, boss, riposo
- Layout generato con BSP (Binary Space Partition) o random walk
- Ogni stanza e' uno schermo (no scrolling dentro la stanza, solo tra stanze)
- Le porte si sbloccano quando tutti i nemici sono sconfitti

### Progressione Floor
- Floor 1-3: nemici base, meccaniche tutorial
- Floor 4-6: nemici combinati, trappole
- Floor 7-9: nemici avanzati, telegraph piu' corti
- Floor 10: Boss finale

---

## CONTROLLI MOBILE

### Layout Touch
```
+----------------------------------+
|                                  |
|           GAME VIEW              |
|                                  |
|                                  |
|                                  |
|   [JOYSTICK]          [PARRY]   |
|      area            [ATTACK]   |
|                       [DODGE]   |
+----------------------------------+
```

- **Joystick virtuale**: zona sinistra dello schermo, appare dove tocchi
- **Attacco**: tap sul bottone destro (tenere premuto = attacco pesante)
- **Dodge**: swipe rapido o bottone dedicato
- **Parry**: bottone dedicato, timing preciso richiesto
- **Direzione attacco**: segue la direzione del joystick

### Responsive
- Canvas si adatta a qualsiasi aspect ratio
- UI scala proporzionalmente
- Zone touch sufficientemente grandi (min 44px per accessibilita')

---

## FASI DI IMPLEMENTAZIONE

### Fase 1: Fondamenta
- Setup progetto (Vite + TypeScript + Canvas)
- Game loop con fixed timestep
- Rendering base di quadratini su canvas
- Input touch + keyboard
- Sistema ECS base

### Fase 2: Il Pezzettino
- Sistema griglia per il corpo del personaggio
- Aggiunta/rimozione quadratini
- Animazioni base (idle breathing, movimento con bounce)
- Forme e calcolo abilita' dalla forma

### Fase 3: Combattimento
- Sistema stamina
- Attacco leggero/pesante con animazioni
- Dodge con i-frames e afterimage
- Parry con feedback visivo
- Hitbox e collision detection
- Hit-stop e screen shake
- Sistema danno (perdita quadratini)

### Fase 4: Nemici
- AI base (inseguimento, attacco)
- Pattern di attacco con telegraph
- 3-4 tipi di nemici base
- Animazioni nemici

### Fase 5: Dungeon
- Generazione procedurale stanze
- Transizioni tra stanze
- Tipi di stanze (combattimento, tesoro, riposo)
- Minimap

### Fase 6: Progressione
- Tipi di quadratini (elementali)
- Sistema loot
- Negozio tra stanze
- Meta-progressione (sblocchi tra run)

### Fase 7: Polish
- Musica e effetti sonori
- Menu principale
- Tutorial/onboarding
- Bilanciamento
- Performance optimization mobile

---

## NOTE TECNICHE

### Performance Mobile
- Object pooling per particelle e proiettili
- Nessuna allocazione durante il gameplay (pre-allocare tutto)
- Canvas 2D e' sufficiente per questo stile grafico
- Target: 60fps su dispositivi di fascia media
- Risoluzione logica fissa (es. 384x216), scalata al display

### Salvataggio
- localStorage per meta-progressione
- Nessun salvataggio mid-run (roguelike puro)
- Seed della run salvabile per condivisione/replay
