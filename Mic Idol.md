# Documento de Especificación Técnica y Plan de Desarrollo: Voice Hero

Este documento establece la arquitectura definitiva, las bases matemáticas de las mecánicas de juego y el plan de ejecución de 15 días para el proyecto **Voice Hero**. La implementación se basa en un entorno de desarrollo de alto rendimiento que elimina servidores intermedios y exprime al máximo la aceleración por hardware.

## 📋 Sección 1: Arquitectura y Stack Tecnológico Completo

Para cumplir con el límite estricto de 15 días y garantizar que el juego se ejecute de forma ultrafluida en laptops con recursos limitados, se descartan los motores de videojuegos tradicionales y se opta por un stack web de renderizado nativo de bajo nivel.

```
+--------------------------------------------------------------------------+
|                             INTERFAZ DE USUARIO                          |
|       React 18 + Vite + Tailwind CSS (Gestión de Menús y Estados)        |
+--------------------------------------------------------------------------+
                                     │
                    Alterna estados de vista y pantallas
                                     ▼
+--------------------------------------------------------------------------+
|                         MOTOR GRÁFICO (GAMEPLAY)                         |
|   PixiJS v8 (Renderizado WebGL/WebGPU a 60 FPS, Capas Transparentes)     |
+--------------------------------------------------------------------------+
          │                                              │
          ▼ Lectura de Pistas                            ▼ Análisis de Audio
+---------------------------+              +---------------------------+
|      ESTRUCTURA LOCAL     |              |     WEB AUDIO ENGINE      |
|  /public/songs/ (Assets)  |              |  AnalyserNode (FFT Real)  |
+---------------------------+              +---------------------------+
                                                         │
                                                         ▼ Efecto Visual
                                           +---------------------------+
                                           |  Espectrograma de Fondo   |
                                           |  (3 Modos Seleccionables) |
                                           +---------------------------+
                                                         ▲
                                                         │ Inyección de Datos
+--------------------------------------------------------┴-----------------+
|                         PROCESAMIENTO DE HARDWARE                        |
|  Web Serial API (Stream de datos desde ESP32 por USB-UART a 115200 baud)  |
|  -> ESP32: Algoritmo de Autocorrelación / YIN (Frecuencia Continua Hz)   |
+--------------------------------------------------------------------------+
```

### Componentes de la Arquitectura

- **Entorno de Construcción y Framework:** **React 18** gestionado a través de **Vite**. React se utiliza de forma exclusiva para renderizar la interfaz de usuario de los menús, las pantallas de carga y las superposiciones. Vite garantiza una compilación instantánea y un entorno de ejecución extremadamente ligero.
    
- **Motor Gráfico (Gameplay Arena):** **PixiJS v8**. Se encarga por completo de la pantalla de juego. Al trabajar directamente sobre un lienzo `<canvas>` acelerado por hardware a través de WebGL o WebGPU, elimina el cuello de botella que causaría intentar mover objetos directamente en el DOM. Es el responsable de renderizar la cinta semitransparente, las notas animadas y el sistema de partículas.
    
- **Diseño e Interfaces:** **Tailwind CSS** + **Lucide React**. Diseño de menús fluido y con consumo de recursos nulo en tiempo de ejecución.
    
- **Comunicación con el Microcontrolador:** **Web Serial API**. Integrada directamente en el navegador. Lee los datos binarios o de texto que el ESP32 envía a través del cable USB sin necesidad de correr un servidor local en segundo plano (como Node.js, WebSockets o Python).
    
- **Motor de Audio y Análisis:** **Web Audio API**. Controla la reproducción de los archivos musicales y expone un nodo de análisis de frecuencia (`AnalyserNode`) para calcular el espectrograma en tiempo real sin consumir ciclos adicionales de la CPU.
    

## 📁 Sección 2: Gestión de Assets y Esquemas de Datos locales

El juego es completamente autónomo y no requiere conexiones a bases de datos en la nube. Todo el contenido se aloja localmente dentro de la estructura interna del proyecto.

### 1. Estructura de Directorios del Proyecto (`/public`)

Los archivos de música, portadas y mapas de notas se organizan de forma estricta dentro del directorio público de Vite para permitir su carga dinámica mediante peticiones asíncronas internas (`fetch`):

Plaintext

```
voice-hero/
├── public/
│   └── songs/
│       ├── perfect_sheeran/
│       │   ├── audio.mp3
│       │   ├── chart.json
│       │   └── cover.jpg
│       └── believer_dragons/
│           ├── audio.mp3
│           ├── chart.json
│           └── cover.jpg
```

### 2. Esquema Estructurado del Archivo de Notas (`chart.json`)

Cada canción cuenta con su propio mapa de notas que define el momento exacto de aparición, la nota musical objetivo, su frecuencia fundamental teórica y la duración del bloque en segundos:

JSON

```
{
  "meta": {
    "songId": "perfect_sheeran",
    "title": "Perfect",
    "artist": "Ed Sheeran",
    "difficulty": "Normal",
    "bpm": 95
  },
  "chart": [
    { "time": 1.50, "duration": 0.80, "note": "G4", "frequency": 392.00 },
    { "time": 2.40, "duration": 0.40, "note": "A4", "frequency": 440.00 },
    { "time": 2.90, "duration": 1.20, "note": "B4", "frequency": 493.88 },
    { "time": 4.50, "duration": 0.60, "note": "G4", "frequency": 392.00 }
  ]
}
```

### 3. Esquema de Puntuaciones y Persistencia (`LocalStorage`)

Las puntuaciones locales, récords históricos y contadores de partidas se serializan directamente en el almacenamiento persistente del navegador (`LocalStorage`) bajo una clave unificada:

JSON

```
{
  "voice_hero_leaderboards": {
    "perfect_sheeran": {
      "plays": 14,
      "highScores": [
        { "name": "ANA", "score": 145200, "accuracy": 98.4, "date": "2026-06-01" },
        { "name": "JON", "score": 122000, "accuracy": 89.1, "date": "2026-05-28" }
      ]
    },
    "believer_dragons": {
      "plays": 3,
      "highScores": [
        { "name": "MAX", "score": 95000, "accuracy": 82.3, "date": "2026-06-02" }
      ]
    }
  }
}
```

## 📐 Sección 3: Metodología Matemática y Mecánicas del Juego

### 1. Lectura del ESP32 y Mapeo Continuo de Frecuencia

El circuito del micrófono captura la señal de la voz, pasa por el amplificador y el seguidor de línea directo al ADC del ESP32. El microcontrolador ejecuta un algoritmo de autocorrelación en tiempo real (o YIN) y envía por puerto serie únicamente un número flotante puro que representa la frecuencia fundamental detectada en Hertz (ej. `440.23\n`). Si la señal no supera el umbral mínimo de ruido configurado, el ESP32 transmite un `0`.

Para lograr que la bolita indicadora del jugador suba y baje de forma completamente continua y orgánica por la pantalla, la frecuencia en Hz recibida del puerto serie se transforma a una escala logarítmica musical. La posición vertical final en píxeles ($y_{\text{visual}}$) dentro de la pantalla se calcula mediante la siguiente relación:

$$y_{\text{target}} = y_{\text{centro}} - \left( \log_2\left(\frac{f_{\text{input}}}{f_{\text{ref}}}\right) \times K_{\text{escala}} \right)$$

Donde:

- $f_{\text{input}}$: Es la frecuencia en Hz que acaba de llegar del ESP32.
    
- $f_{\text{ref}}$: Es la frecuencia de referencia base correspondiente a la nota más baja del rango visible en pantalla (ej. $C4 = 261.63\text{ Hz}$).
    
- $K_{\text{escala}}$: Constante multiplicadora de píxeles que determina la separación física vertical entre cada semitono musical en la pantalla.
    
- $y_{\text{centro}}$: El centro geométrico vertical de la zona de juego.
    

### 2. Suavizado de Movimiento por Interpolación Lineal (LERP) y Estela (Trail)

Si la bolita saltara instantáneamente a la posición de la frecuencia calculada, el ruido natural de la voz humana provocaría un parpadeo visual molesto. Para solucionar esto, la posición real de la bolita en cada frame se calcula aplicando interpolación lineal (**LERP**) respecto al objetivo:

$$y_{\text{actual}} = y_{\text{actual}} + (y_{\text{target}} - y_{\text{actual}}) \times K_{\text{lerp}} \times dt$$

Donde $K_{\text{lerp}}$ es el factor de amortiguación (un valor óptimo es $0.25$) y $dt$ es el Delta Time que entrega el bucle de PixiJS para mantener la velocidad constante sin importar bajones de frames.

#### Mecánica de la Estela (Trail Effect)

Cuando el usuario canta de fondo sin acertar ninguna nota activa, la bolita genera una estela de movimiento continua:

1. En cada frame, se guardan las coordenadas actuales $(x, y)$ de la bolita en un array de tamaño fijo (máximo 30 elementos).
    
2. Se utiliza la clase `PIXI.Graphics` para dibujar una línea continua uniendo estos puntos históricos.
    
3. El grosor de la línea decrece gradualmente desde la cabeza de la bolita hacia la punta de la cola, aplicando un gradiente de opacidad decreciente (`alpha` de $1.0$ a $0.0$) para crear un efecto de desvanecimiento de humo o neón.
    

### 3. Simulación de Perspectiva 3D en la Cinta de Notas (Falso 3D)

La cinta horizontal sobre la cual se desplazan las notas cuenta con un acabado semitransparente (`alpha = 0.4`) para permitir la visibilidad completa de los espectrogramas de fondo. Las notas musicales fluyen de **Derecha a Izquierda**.

Para proyectar una sensación de profundidad tridimensional falsa sin incurrir en costes de cálculo en 3D real, las coordenadas de cada bloque de nota se distorsionan sobre el Canvas 2D utilizando una matriz de proyección en perspectiva basada en la distancia:

```
[Fuga / Fondo]                                                       [Entrada]
X = 1280 (Ancho Max) ───────────────────────────────────────────────> X = 0
Ancho de Nota Pequeño                                       Ancho de Nota Grande
Alto de Nota Delgado                                        Alto de Nota Grueso
+──────────────────────────────────────────────────────────────────────────+
|  Línea de Meta (X = 150)                                                 |
|      │        ___________________________________________                |
|      │       /   Nota en Proyección 3D                  /                |
|      │      /__________________________________________/                 |
|      │                                                                   |
+──────────────────────────────────────────────────────────────────────────+
```

La posición $x$ en la pantalla de la nota se define por el tiempo de juego, pero su escala y altura vertical se deforman dividiendo por un factor de profundidad ficticio ($z$), simulando una convergencia hacia un punto de fuga situado a la derecha de la pantalla:

$$x_{\text{render}} = X_{\text{meta}} + \frac{(t_{\text{nota}} - t_{\text{actual}}) \times S_{\text{velocidad}}}{z}$$

$$\text{Alto}_{\text{render}} = \frac{\text{Alto}_{\text{base}}}{z}$$

Donde $z$ disminuye linealmente a medida que la nota avanza hacia la izquierda, causando que la nota se expanda visualmente y acelere su desplazamiento de forma orgánica conforme se aproxima a la línea de impacto del jugador ($X_{\text{meta}} = 150\text{px}$).

### 4. Sistema de Puntuación Continuo y Margen de Tolerancia

En lugar de registrar aciertos instantáneos con botones, el sistema evalúa la permanencia del tono de voz sobre la nota exigida frame a frame.

- **Puntaje de Referencia:** Un segundo completo cantando la nota perfecta otorga un máximo de **1000 puntos**. Por lo tanto, en cada ejecución del frame, la puntuación máxima potencial acumulable aumenta según la duración del intervalo temporal: $\text{Puntos}_{\text{frame}} = 1000 \times dt$.
    
- **Margen de Tolerancia Técnica (Cents):** La voz del usuario no tiene que ser perfecta en frecuencia exacta. Se establece una ventana de tolerancia medida en **cents** (subdivisiones musicales de un semitono):
    

$$\Delta_{\text{cents}} = 1200 \times \log_2\left(\frac{f_{\text{input}}}{f_{\text{objetivo}}}\right)$$

Si el valor absoluto de $|\Delta_{\text{cents}}| \le 25$ cents, el frame se considera un **Acierto Absoluto** y se le asigna el total de los puntos al jugador. Si se encuentra entre $26$ y $50$ cents, se considera **Acierto Parcial** otorgando el $50\%$ de los puntos. Valores mayores no suman puntuación.

- **Porcentaje de Acierto Dinámico (Accuracy):** Se recalcula en cada frame de juego en tiempo real:
    

$$\text{Accuracy (\%)} = \left( \frac{\text{Puntaje Acumulado por el Usuario}}{\text{Puntaje Máximo Teórico Hasta el Frame Actual}} \right) \times 100$$

### 5. Sistema de Partículas ("Efecto Quemado")

Cuando ocurre un acierto continuo en la zona de meta, se deshabilita la estela normal y se activa el modo de fuego en la bolita:

1. En cada frame de acierto, se instancian entre 3 y 5 objetos de partículas físicas vectoriales en la coordenada exacta de la bolita.
    
2. Cada partícula nace con un radio aleatorio ($2\text{px} - 6\text{px}$), velocidades de dispersión aleatorias en los ejes $X$ e $Y$, y un color seleccionado de una paleta ígnea (amarillo vibrante, naranja eléctrico, rojo carmesí).
    
3. En el ciclo de actualización, las partículas reducen su opacidad de manera progresiva (`this.alpha -= 2.0 * dt`). Una vez que la opacidad es menor o igual a cero, se remueven de la memoria de PixiJS para evitar fugas de rendimiento.
    

### 6. Motor del Espectrograma de Fondo (3 Modos con Web Audio API)

La música se rutea a través de un `AnalyserNode` con un tamaño de buffer FFT de 256 muestras, devolviendo un array continuo de datos de frecuencias de audio. Se implementan tres algoritmos intercambiables para pintar el fondo de la pantalla debajo de la pista transparente:

#### Modo A: Barras Clásicas (Estilo Windows Media Player)

Se renderiza una cuadrícula simétrica de 64 rectángulos verticales finos alineados en el borde inferior de la pantalla. La altura de cada barra se modifica directamente según el volumen del canal de frecuencia correspondiente:

$$\text{Altura}_{\text{barra}} = \text{dataArray}[i] \times 1.8$$

Tienen una opacidad baja fija (`alpha = 0.25`) y se pintan con un degradado que cambia de azul cian a violeta profundo.

#### Modo B: Onda de Neón (Osciloscopio Eléctrico)

Se capturan los datos de forma de onda temporal (Waveform) en lugar de las frecuencias. Utilizando la API gráfica de PixiJS, se traza una línea continua horizontal estilizada que cruza la pantalla. La amplitud de la línea oscila de arriba a abajo reflejando las ondas de presión sonora del micrófono y la música. Se le aplica un filtro de desenfoque nativo (`BlurFilter`) para crear el resplandor de neón.

#### Modo C: Pulso Radial Psicodélico

Las barras de frecuencia no se alinean de forma lineal, sino de manera radial simulando los rayos de un sol en el centro del Canvas. Las bajas frecuencias (baterías y bajos) controlan el radio del círculo central, provocando que toda la pantalla "respire" y lata con fuerza coincidiendo con los golpes de ritmo de la canción.

## 🎨 Sección 4: Especificación de Interfaces y Pantallas UI/UX

Toda la maquetación de la interfaz de usuario se implementa mediante componentes modulares de React estructurados con clases de utilidad de Tailwind CSS.

### 1. Pantalla de Menú Principal

- **Distribución:** Diseño limpio y centrado sobre un fondo oscuro texturizado con partículas ambientales lentas.
    
- **Opciones Disponibles:**
    
    - `Seleccionar Canción`: Cambia el estado de la vista para cargar la biblioteca musical.
        
    - `Ver Puntuaciones y Ajustes`: Despliega el panel unificado de control técnico del juego.
        

### 2. Pantalla de Selección de Canción (Esquema de Doble Columna)

- **Columna Izquierda (Explorador de Archivos):** Lista scrolleable que renderiza tarjetas individuales para cada canción cargada en la carpeta pública. Cada tarjeta muestra la carátula (`cover.jpg`), el título de la canción, el artista, la puntuación máxima histórica extraída de `LocalStorage` y un contador de las veces que ha sido jugada.
    
- **Columna Derecha (Tabla de Clasificación Dinámica):** Al pasar el cursor o seleccionar una canción de la lista izquierda, la columna derecha lee los registros históricos guardados y renderiza un podio ordenado del Top 5 de puntuaciones en orden estrictamente descendente, mostrando el nombre del usuario, el puntaje total obtenido y el porcentaje de precisión final de la ejecución.
    

### 3. Ajustes Técnicos Avanzados

Para garantizar que el juego funcione perfectamente el día de la exposición, se incluyen cuatro controles de calibración esenciales en la interfaz:

- **Compensación de Latencia de Audio (Audio Offset Slider):** Permite añadir un retraso o adelanto manual que oscila entre $-200\text{ms}$ y $+200\text{ms}$. Esto ayuda a sincronizar perfectamente el momento visual en que la nota pisa la meta con el búfer de reproducción de audio del hardware.
    
- **Filtro de Suavizado del ESP32 (Smoothing Window):** Selector numérico que controla la cantidad de muestras de frecuencia consecutivas que el juego promedia antes de mover la bolita del jugador. Un valor bajo da una respuesta instantánea pero nerviosa; un valor alto genera un movimiento sumamente suave pero añade latencia visual.
    
- **Umbral de Puerta de Ruido (Noise Gate Threshold):** Ajuste de sensibilidad del micrófono. Ignora por completo cualquier frecuencia recibida si la amplitud o el volumen capturado está por debajo del límite configurado, evitando que el ruido de la sala de exposición mueva la bolita por error.
    
- **Volumen General (Master Volume Slider):** Un slider que manipula directamente el nodo de ganancia principal (`GainNode`) de la Web Audio API para subir o bajar la música de fondo sin distorsionar el análisis del espectrograma.
    

### 4. Pantalla de Gameplay e Interfaz de Pausa

- **Visualización en Tiempo Real:** En la esquina superior derecha de la pantalla, superpuesto sobre el canvas transparente de PixiJS, se muestra un widget estilizado con el marcador de puntos acumulados y el porcentaje de acierto actual.
    
- **Menú de Pausa (Ubicación: Esquina Superior Izquierda):** Al presionar la tecla `Escape` o interactuar con un botón discreto de tres líneas, el bucle de PixiJS congela su actualización por completo y la música se pausa. Se despliega una tarjeta de menú flotante con un efecto de desenfoque de fondo de cristal (`backdrop-blur-md`) que ofrece cuatro opciones directas:
    
    1. `Continuar`: Reanuda el hilo de reproducción de audio y el ticker gráfico en el mismo milisegundo en que se pausó.
        
    2. `Reiniciar`: Reinicia el puntero de reproducción de audio a cero, vacía los arrays de partículas y estelas, borra las puntuaciones de la partida actual y vuelve a comenzar.
        
    3. `Control de Volumen`: Slider integrado directamente en la interfaz de pausa para ajustar la comodidad acústica sobre la marcha sin abandonar el juego.
        
    4. `Salir al Menú`: Destruye de forma segura la instancia de PixiJS, detiene la captura del flujo de datos del puerto serie y regresa al Menú Principal.
        

## 📅 Sección 5: Plan de Desarrollo Detallado de 15 Días

El desarrollo se divide en un flujo de trabajo paralelo: la manufactura y pruebas de hardware se ejecutan en los primeros días, permitiendo que la fase final del proyecto se concentre exclusivamente en el pulido de software.

### 🛠️ Fase 1: Hardware Crítico y Tubería de Datos Serie (Días 1 a 5)

- **Día 1: Cierre del Diseño Electrónico y Pedido de PCB**
    
    - _Requerimiento:_ Finalizar el esquema de interconexión del micrófono, el amplificador operacional y los pines del ADC del ESP32. Generar los archivos Gerber de la PCB alargada y enviarlos a fabricación exprés.
        
- **Día 2: Programación del Firmware del ESP32**
    
    - _Requerimiento:_ Desarrollar el código de autocorrelación en C++/Arduino para calcular la frecuencia fundamental en Hz. Implementar el filtro que descarta armónicos y configurar el envío de strings limpios a través del puerto serie USB a 115200 bauds.
        
- **Día 3: Modelado 3D de la Carcasa del Micrófono**
    
    - _Requerimiento:_ Diseñar en CAD el chasis cilíndrico del micrófono. Asegurar el espacio interno para alojar la PCB alargada, el conector de salida USB en la base y la rejilla del micrófono en la parte superior.
        
- **Día 4: Impresión 3D del Hardware**
    
    - _Requerimiento:_ Mandar a imprimir las piezas del chasis en la impresora 3D local. Verificar tolerancias mecánicas, roscas y encajes de los componentes.
        
- **Día 5: Sandbox de Conexión Web Serial**
    
    - _Requerimiento:_ Crear una aplicación web mínima en Vite + React que abra con éxito el puerto serie del navegador, capture el string del ESP32 sin pérdidas y lo muestre en un texto en pantalla.
        

### 🎨 Fase 2: Construcción del Motor Gráfico PixiJS (Días 6 a 9)

- **Día 6: Inicialización del Ciclo de Vida del Canvas**
    
    - _Requerimiento:_ Montar el componente base de PixiJS en React. Configurar el tamaño fijo ($1280 \times 720\text{px}$) y programar el hook de destrucción limpia de texturas para evitar fugas de memoria al cambiar de menús.
        
- **Día 7: Renderizado de la Cinta y Desplazamiento de Notas**
    
    - _Requerimiento:_ Escribir el algoritmo que lee el archivo `chart.json` y dibuja los trapecios de las notas aplicando las fórmulas de falso 3D. Asegurar el desplazamiento fluido de derecha a izquierda sincronizado con el tiempo de la pista de audio.
        
- **Día 8: Implementación del Tono Continuo, LERP y Estela**
    
    - _Requerimiento:_ Programar la bolita del jugador en el eje $X = 150$. Conectar los valores de Hz del Web Serial para actualizar la posición vertical de forma continua usando la escala logarítmica y suavizar los movimientos abruptos con LERP. Desarrollar el array histórico para pintar la estela (trail).
        
- **Día 9: Motor de Partículas y Efectos Visuales Especiales**
    
    - _Requerimiento:_ Desarrollar la clase orientada a objetos para la gestión de partículas. Programar el disparador que genera las explosiones de fuego de neón en la coordenada de impacto exacta si el tono del usuario coincide con la nota activa.
        

### 🎼 Fase 3: Integración de Audio y Sistemas de Juego (Días 10 a 12)

- **Día 10: Ensamblaje del Hardware y Conexión de Audio**
    
    - _Requerimiento:_ Recibir e inspeccionar la PCB fabricada, soldar los componentes electrónicos, ensamblar el circuito dentro de la carcasa 3D terminada y comprobar que transmite datos estables por el cable USB. Conectar el reproductor de música en React usando Web Audio API.
        
- **Día 11: Programación del Espectrograma de Fondo de 3 Modos**
    
    - _Requerimiento:_ Conectar el `AnalyserNode` a la música de fondo. Escribir los tres algoritmos gráficos de PixiJS para renderizar las barras clásicas, la línea de onda de neón y el pulso radial. Añadir un botón para alternar dinámicamente entre estos estilos de fondo.
        
- **Día 12: Sistema de Puntuación Frame a Frame y Persistencia**
    
    - _Requerimiento:_ Implementar el validador de cents de desviación musical en cada frame del bucle. Calcular el score acumulado, la precisión en tiempo real y enlazar los eventos de fin de canción para guardar de forma persistente los récords en `LocalStorage`.
        

### 🖥️ Fase 4: Interfaces de Usuario, Calibración y Pruebas Finales (Días 13 a 15)

- **Día 13: Maquetación de Menús y Componente de Pausa**
    
    - _Requerimiento:_ Diseñar el Menú Principal, la pantalla de Selección de canciones con la doble columna (lista de canciones vs récords) y el panel flotante de Ajustes. Programar la lógica del Menú de Pausa en la esquina superior izquierda con las opciones de reinicio y manipulación del volumen.
        
- **Día 14: Configuración del Contenido e Ingesta de Canciones**
    
    - _Requerimiento:_ Descargar 3 canciones muestra de YouTube, aislar la voz melódica original con software externo, procesar el archivo resultante con la IA de transcripción musical para generar los archivos de notas MIDI y transformarlos a los esquemas de archivos JSON del proyecto.
        
- **Día 15: Calibración Final del Retraso y Pruebas de Estrés**
    
    - _Requerimiento:_ Conectar el micrófono físico impreso en 3D a la aplicación, ajustar los deslizadores de compensación de latencia de audio y sensibilidad de ruido para neutralizar la acústica del entorno. Validar el rendimiento sostenido a 60 FPS estables y empaquetar la compilación de producción local lista para la exposición de proyectos.