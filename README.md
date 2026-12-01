# Volvió a volar — La bajada de Mendiolaza

Juego web corto de autos locos, en homenaje al **Comodoro Carlos Rinke** («Numeral de hierro») y al
auto-avión **A-4 C-207** del equipo *Undercovers*, que salió 1° en Autos Locos Mendiolaza con una
bajada de 34 segundos.

Elegís el auto, bajás la calle esquivando fardos, barriles y conos, saltás las rampitas y llegás a la
bandera a cuadros contra reloj. El circuito sale de una semilla fija, así que es igual para todos.

- **Stack:** Vite + TypeScript + Three.js. Los menús están hechos en HTML/CSS y el audio sale de Web
  Audio API, sin archivos de sonido.
- **Build:** 100 % estático (`dist/`), deployable en Netlify, Vercel o GitHub Pages.
- **Peso:** unos 175 KB gzip de JS más 3 KB de CSS y la tipografía Anton autoalojada.

## Correrlo

Requiere Node 20 o superior.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # typecheck + build a dist/
npm run preview    # sirve dist/ para probar el build
```

Para probarlo en el celular en la misma red Wi-Fi, usá `npm run dev -- --host` y abrí la IP que te muestra.

## Controles

| Dispositivo | Doblar |
| --- | --- |
| Celular | Tocá la mitad izquierda o derecha de la pantalla, o deslizá el dedo (control analógico) |
| Compu | Flechas ← → o A / D |

La velocidad es automática y crece con la pendiente. Un choque te frena (sin game over). Cada rampita
te hace volar un momento con cámara lenta y al aterrizar te da un pequeño empujón.

## El recorrido

1. **Largada a pulmón.** El auto arranca quieto arriba de una torre de madera de 5 m. Al sonar "¡LARGADA!",
   dos ayudantes del equipo lo empujan corriendo unos 5 m (≈ 25 km/h). En el borde lo sueltan y se quedan
   festejando. Durante el empuje no se dobla.
2. **Bajada a 45°.** Desde el borde de la torre el auto cae por una rampa a 45° (con curvas de transición
   arriba y abajo) y llega a la calle a ≈ 45 km/h. Ya se maneja en la bajada; la torre es más angosta que
   la calle.
3. **Rampa serrucho.** Es lo primero al pie de la bajada: 5 dientes con el filo amarillo. Al caer de cada
   diente el auto da un saltito (sacudón y ruido), sin el impulso extra de las rampitas.
4. **Obstáculos aleatorios** (con semilla fija): fardos, barriles, conos, nubes de humo de colores y rampitas.
5. **Slalom de portones** (desde los 300 m, con arco "SLALOM"): son 5 portones alternados. Cada uno es una
   pared de fardos de alfalfa que cierra medio ancho de la calle, y hay que zigzaguear por el lado libre.
6. **Espuma loca** (≈ 60 m antes de la llegada, con arco "ESPUMA LOCA"): cubre todo el ancho, así que es
   obligatorio atravesarla. Frena un poco, el público tira espuma desde los costados y la pantalla queda
   salpicada mientras estás adentro.

## Puntos

Además del tiempo hay un contador de puntos (arriba, debajo del cronómetro). Los valores están en
`POINTS`, dentro de `src/config.ts`:

| Evento | Puntos |
| --- | --- |
| Saltar una rampita | +100 |
| Pasar un portón del slalom sin tocar nada | +50 |
| Llevarte puesto un cono | −20 |
| Llevarte puesto un fardo de alfalfa del slalom | −30 |
| Llevarte puesto un barril | −40 |
| Llevarte puesto un fardo | −50 |

El máximo con el circuito actual es 750 (5 rampitas y 5 portones). La tabla se ordena por tiempo y los
puntos se muestran en cada fila, en la pantalla final y al compartir.

## Tabla de tiempos

Hay una interfaz `LeaderboardService` (`src/leaderboard/types.ts`) con dos implementaciones:

1. **`LocalLeaderboard`:** guarda en `localStorage` y funciona sin configurar nada.
2. **`SupabaseLeaderboard`:** es una tabla online compartida. Usa la API REST con `fetch`, sin SDK.

Si existen las variables de Supabase se usa la online. Si la red falla, se cae a la local, que además
guarda siempre una copia.

### Activar Supabase

1. Creá un proyecto gratis en [supabase.com](https://supabase.com).
2. En **SQL Editor**, pegá y ejecutá [`supabase/schema.sql`](supabase/schema.sql). Ese script crea la
   tabla `times` con:
   - `CHECK` de nombre (2–16 caracteres, sin `<>` ni comillas), auto válido, tiempo entre 25 s y 10 min
     y puntos entre −5000 y 5000;
   - RLS que solo permite `SELECT` e `INSERT` al rol `anon` (no hay `UPDATE` ni `DELETE`);
   - un trigger anti-spam opcional (máximo 30 envíos por minuto en total).
   Si ya habías creado la tabla con la versión anterior, volvé a ejecutar el script: el `alter table ... add
   column if not exists score` agrega la columna de puntos sin borrar nada.
3. En **Project Settings → API**, copiá la *Project URL* y la *anon public key*.
4. Copiá `.env.example` a `.env` y completalo:

   ```bash
   VITE_SUPABASE_URL=https://xxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=eyJ...
   ```

5. `npm run build`. Las variables se inyectan en el build. En Netlify o Vercel cargalas como
   *Environment variables* del sitio.

> La anon key es pública por diseño: va en el JS del navegador. La seguridad la dan RLS y los `CHECK`.
> **`.env` está en `.gitignore`: nunca lo commitees.**

### Anti-trampa (básico)

- **Cliente** (`src/leaderboard/validate.ts`): sanea el nombre, exige un tiempo mínimo plausible
  (`MIN_PLAUSIBLE_MS` = 25 s en `src/config.ts`; una bajada perfecta ronda los 29–31 s) y permite como
  máximo 15 envíos por sesión de navegador.
- **Servidor:** los `CHECK` de la tabla y el rate limit global.

Es suficiente para una tabla entre amigos, pero no es inviolable: alguien con conocimientos puede llamar
a la API a mano con un tiempo dentro del rango. Para algo más serio haría falta validar la carrera del
lado del servidor (por ejemplo, con una Edge Function que reciba los inputs y re-simule la física, que
es determinística y está aislada en `src/game/physics.ts`).

## Deploy

El build usa `base: './'`, así que funciona en la raíz o en una subcarpeta.

- **Netlify:** usá build command `npm run build` y publish directory `dist`. También podés arrastrar la
  carpeta `dist/` a app.netlify.com/drop.
- **Vercel:** importá el repo. Detecta Vite solo: build `npm run build` y output `dist`.
- **GitHub Pages (configurado):** `.github/workflows/deploy.yml` compila y publica en cada push a `main`.
  En el repo, en Settings → Pages, la fuente tiene que ser "GitHub Actions". Para tener la tabla online,
  cargá `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` en Settings → Secrets and variables → Actions. Sin
  esos secrets el juego funciona igual, con la tabla guardada en cada dispositivo.

## El modelo 3D del A-4

La carpeta del proyecto no traía modelo 3D, así que el A-4 está modelado **proceduralmente** en
`src/cars/a4Procedural.ts` a partir de la foto de referencia. Tiene fuselaje con camuflaje
verde/marrón, toma de aire con rejilla, alas delta, canards, deriva con bandera, escarapelas, matrícula
C-207, las dos siluetas de barcos del auto real, cockpit abierto con piloto, tobera roja y ruedas de rayos con faros. Ronda los 4.700 triángulos.

### Usar un modelo propio (.glb)

1. Si el modelo está en `.obj`, `.fbx` u otro formato, convertilo a `.glb`:

   ```bash
   npx obj2gltf -i a4.obj -o a4.glb                # desde OBJ
   # FBX: abrilo en Blender → File → Export → glTF 2.0 (.glb)
   ```

2. Optimizalo para celular (menos de 50k triángulos, texturas de 1024 px como máximo, meshopt):

   ```bash
   npx @gltf-transform/cli optimize a4.glb a4-opt.glb \
     --compress meshopt --texture-size 1024 --simplify-ratio 0.5
   ```

3. Guardalo como `src/assets/models/a4.glb` y volvé a buildear. `src/cars/loadCar.ts` lo detecta en el
   build (`import.meta.glob`), lo centra, lo apoya en el piso y lo escala a 4,4 m de largo.
4. Si queda mirando para otro lado, ajustá `A4_GLB_YAW`. El juego espera que el frente mire hacia −Z.
   Si los nodos de las ruedas se llaman `wheel*` o `rueda*`, giran solos.
5. Si el `.glb` falla al cargar, el juego usa el A-4 procedural, así que nunca queda roto.

## Estructura

```
src/
  main.ts                 flujo de pantallas y cableado UI ↔ juego
  config.ts               pista, autos (stats), física, anti-trampa
  game/
    Game.ts               renderer, cámara, modos (menú, showroom, cuenta, carrera, llegada)
    physics.ts            simulación pura y determinística (testeable sin navegador)
    trackMath.ts          pendiente y altura de la calle
    obstacleLayout.ts     obstáculos generados con semilla
    obstacles.ts          vista instanciada de los obstáculos y reacción a los choques
    world.ts              calle, vallas, público, casas, sierras, largada (torre + bajada 45° + serrucho), arcos, llegada
    particles.ts          humo y polvo en un solo draw call
  cars/                   A-4 procedural, La Pava Turbo, El Alfajor, los 2 ayudantes, cargador .glb, texturas
  input/Input.ts          táctil (mitades y deslizar) y teclado
  audio/Sfx.ts            pitidos, golpes, viento, tribuna y rodado (Web Audio)
  leaderboard/            LeaderboardService, Local, Supabase, validación
  ui/styles.css
supabase/schema.sql
```

## Ajustes rápidos

Todo lo que se puede tunear está en `src/config.ts`:

- largo de la pista: `TRACK_LENGTH`;
- semilla del circuito: `TRACK_SEED`;
- stats de cada auto;
- ganancia por pendiente: `PHYS.gravityGain`;
- resistencia: `PHYS.drag`;
- tiempo mínimo válido: `MIN_PLAUSIBLE_MS`.

Si cambiás la semilla o la física, los tiempos viejos de la tabla dejan de ser comparables.

## Rendimiento

- Todo el escenario está instanciado y partido en tramos de 80 m. En la carrera la escena ronda los
  70k triángulos y unos 180 draw calls, contando la pasada de sombras.
- Si el equipo no sostiene unos 40 fps, el juego baja solo a pixel ratio 1 y apaga las sombras.

## Créditos y derechos

Todo el contenido (modelos, texturas y sonidos) se genera por código. La única excepción es la
tipografía **Anton** (SIL Open Font License), autoalojada vía `@fontsource/anton`. El juego no usa
marcas, personajes ni música de terceros, y no tiene contenido bélico: es sobre la carrera.
