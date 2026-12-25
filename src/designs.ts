import type { Project } from './model';
import { box, design } from './templates';

/** Ready-made designs for the gallery, drawn for this project on a 200 x 200 grid. Back to front. */
const stars = (list: [number, number, number][]) => list.map(([x, y, s]) => ['Star', 'star', x, y, s] as const);
const cactus = (x: number, y: number, k: number) => { const f = (v: number) => (v * k).toFixed(2), q = (a: number, b: number) => `${(x + a * k).toFixed(2)} ${(y + b * k).toFixed(2)}`; return `M${q(-6, 0)}V${(y - 52 * k).toFixed(2)}a${f(6)} ${f(6)} 0 0 1 ${f(12)} 0V${(y - 26 * k).toFixed(2)}h${f(7)}v${f(-12)}a${f(4)} ${f(4)} 0 0 1 ${f(8)} 0v${f(20)}h${f(-15)}V${y}ZM${q(-5, -16)}h${f(-16)}v${f(-20)}a${f(4)} ${f(4)} 0 0 1 ${f(8)} 0v${f(12)}h${f(8)}Z`; };

export const fox = (): Project => design('Fox under the moon', ({ path, shape, layer }) => [
  layer('Glow', '#f7dfa0', [], true),
  layer('Night sky', '#2b3a67', [shape('Moon', 'circle', 66, 22, 68, 68, 'hole'), ...stars([[28, 34, 7], [46, 70, 6], [150, 30, 7], [168, 66, 6], [24, 92, 6]]).map(([n, s, x, y, k]) => shape(n, s, x, y, k, k, 'hole'))], true),
  layer('Far forest', '#4a6d8c', [path('Ridge', 'M0 200V122Q30 104 62 118T128 112T200 120V200Z'), ...[[18, 92, 18, 36], [40, 98, 15, 30], [146, 92, 18, 36], [168, 86, 20, 42]].map(([x, y, w, h]) => shape('Pine', 'pine', x, y, w, h))]),
  layer('Hill', '#2f5561', [path('Hill', 'M0 200V158Q50 126 100 128T200 156V200Z'), shape('Fox', 'fox', 74, 88, 50, 66, 'glue', '#d9743a'), path('Tail tip', 'M116 126Q124 131 123 141Q121 148 117 149Q116 138 111 134Z', 'glue', '#fbf3e4')]),
  layer('Front trees', '#14262b', [path('Ground', 'M0 200V182Q60 166 110 180T200 174V200Z'), shape('Grass', 'grass', 60, 164, 34, 20), shape('Grass', 'grass', 112, 164, 30, 20), shape('Tall pine', 'pine', -16, 48, 54, 140), shape('Tall pine', 'pine', 160, 62, 52, 124)]),
]);

export const whale = (): Project => design('Whale at sunset', ({ path, shape, layer }) => [
  layer('Glow', '#fff0c2', [], true),
  layer('Sunset', '#f2a97e', [shape('Sun', 'circle', 78, 34, 52, 52, 'hole'), shape('Cloud', 'cloud', 24, 34, 40, 20, 'glue', '#fbe3cf'), shape('Cloud', 'cloud', 142, 50, 34, 17, 'glue', '#fbe3cf')], true),
  layer('Far water', '#6fa9b8', [path('Water', 'M0 200V104Q14 96 28 104T56 104T84 104T112 104T140 104T168 104T200 104V200Z'), shape('Boat', 'boat', 142, 72, 30, 36, 'paper')]),
  layer('Middle water', '#3f7f97', [path('Water', 'M0 200V132Q18 122 36 132T72 132T108 132T144 132T180 132T200 130V200Z'), shape('Whale', 'whale', 42, 104, 92, 54, 'glue', '#24405c'), path('Eye', 'M61 136a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0 -5.2 0Z', 'glue', '#ffffff')]),
  layer('Front water', '#1d3f57', [path('Water', 'M0 200V158Q20 144 40 158T80 158T120 158T160 158T200 156V200Z')]),
]);

export const lighthouse = (): Project => design('Lighthouse', ({ path, shape, layer }) => [
  layer('Sky', '#bfdcea', [shape('Cloud', 'cloud', 26, 34, 52, 24, 'glue', '#ffffff'), shape('Cloud', 'cloud', 134, 62, 42, 20, 'glue', '#ffffff'), shape('Gull', 'bird', 70, 74, 22, 14, 'glue', '#3b4a5a'), shape('Gull', 'bird', 44, 88, 16, 10, 'glue', '#3b4a5a')], true),
  layer('Sea', '#5d9bb5', [path('Sea', 'M0 200V128Q14 121 28 128T56 128T84 128T112 128T140 128T168 128T200 128V200Z')]),
  layer('Lighthouse', '#f6efe2', [path('Lighthouse', 'M100 200L107 78H102V71H109V54L122 42L135 54V71H142V78H137L144 200ZM0 200V188H200V200Z'), path('Stripes', 'M106 96H138L139.4 118H104.6ZM103.4 140H140.6L142 162H102Z', 'glue', '#c8473c'), path('Lamp', box(114, 56, 16, 13), 'glue', '#ffd45c'), path('Roof', 'M107 54L122 40L137 54Z', 'glue', '#c8473c')]),
  layer('Cliff', '#4f7a5b', [path('Cliff', 'M0 200V178Q40 174 70 160T120 150Q160 146 200 158V200Z'), shape('House', 'house', 158, 122, 30, 34)]),
  layer('Rocks', '#24424f', [path('Rocks', 'M0 200V166L20 158L38 172L56 168L74 182L104 178L126 188L156 182L176 190L200 180V200Z'), shape('Grass', 'grass', 150, 170, 26, 18)]),
]);

export const desert = (): Project => design('Desert sunset', ({ path, shape, layer }) => [
  layer('Glow', '#ffe2a3', [], true),
  layer('Sky', '#ef9a5e', [shape('Sun', 'circle', 60, 44, 80, 80, 'hole')], true),
  layer('Far mesas', '#cf6a48', [path('Mesas', 'M0 200V118H18L24 98H58L64 118H84L88 108H112L116 118H138L146 84H178L186 118H200V200Z')]),
  layer('Dunes', '#9c4340', [path('Dunes', 'M0 200V150Q40 126 84 144T200 134V200Z'), path('Cactus', cactus(60, 146, 0.62)), path('Cactus', cactus(140, 156, 0.62))]),
  layer('Front', '#4a2332', [path('Ground', 'M0 200V178Q70 160 130 176T200 170V200Z'), path('Big cactus', cactus(46, 184, 1.5)), path('Big cactus', cactus(164, 182, 1.15))]),
]);

export const haunted = (): Project => design('Haunted house', ({ path, shape, layer }) => [
  layer('Glow', '#ffc266', [], true),
  layer('Night sky', '#4b2f6b', [shape('Moon', 'circle', 100, 24, 62, 62, 'hole'), shape('Bat', 'bird', 34, 42, 30, 17, 'glue', '#1c1326'), shape('Bat', 'bird', 60, 68, 22, 13, 'glue', '#1c1326'), shape('Bat', 'bird', 22, 78, 20, 11, 'glue', '#1c1326')], true),
  layer('Far hill', '#7a4a86', [path('Hill', 'M0 200V140Q50 112 100 124T200 116V200Z')]),
  layer('House', '#241730', [
    path('Hill', 'M0 200V170Q40 150 90 146T200 162V200Z'), path('House', 'M70 152V104H64L84 78H88V62H96V70L104 60L108 78H112V52L126 28L140 52V96H150L156 106H150V154Z'),
    path('Windows', `${box(80, 108, 9, 14)}${box(98, 108, 9, 14)}${box(121, 60, 10, 14)}${box(121, 108, 9, 14)}`, 'glue', '#ffc266'), path('Door', 'M96 150V136Q102 128 108 136V150Z', 'glue', '#c8643c'),
  ]),
  layer('Front', '#120b1a', [
    path('Ground', 'M0 200V184Q70 176 200 184V200Z'), path('Fence', [16, 32, 48, 64, 80, 120, 136, 152, 168].map(x => `M${x} 186V160L${x + 3.5} 154L${x + 7} 160V186Z`).join('') + box(8, 165, 80, 4) + box(116, 165, 76, 4)), path('Pumpkin stand', box(90, 171, 22, 18)),
    path('Pumpkins', 'M88 186Q82 178 88 171Q94 166 101 170Q108 166 114 171Q120 178 114 186Q101 190 88 186Z', 'glue', '#ea7a2c'), path('Face', 'M93 176L98 176L95.5 172ZM104 176H109L106.5 172ZM93 180Q101 187 109 180Q101 183 93 180Z', 'glue', '#120b1a'),
  ]),
]);

export const cabin = (): Project => design('Snowy cabin', ({ path, shape, layer }) => [
  layer('Glow', '#fff3cf', [], true),
  layer('Night sky', '#2c4672', [shape('Moon', 'moon', 146, 28, 20, 30, 'hole'), ...stars([[28, 32, 7], [58, 48, 6], [92, 28, 7], [122, 54, 6], [40, 76, 6], [172, 80, 6]]).map(([n, s, x, y, k]) => shape(n, s, x, y, k, k, 'hole'))], true),
  layer('Snowy hills', '#a9c3dc', [path('Hills', 'M0 200V122Q36 88 76 112T140 104T200 118V200Z')]),
  layer('Forest', '#2f6455', [path('Ground', 'M0 200V164H200V200Z'), ...[[10, 100, 32, 68], [36, 112, 26, 56], [140, 108, 28, 60], [162, 96, 34, 72]].map(([x, y, w, h]) => shape('Pine', 'pine', x, y, w, h))]),
  layer('Snow', '#ffffff', [
    path('Snow', 'M0 200V160Q50 142 100 150T200 156V200Z'), path('Cabin wall', 'M66 170V120L100 88L134 120V170Z'), path('Cabin', 'M70 168V120L100 95L130 120V168Z', 'glue', '#8a5633'), path('Roof', 'M60 120L100 84L140 120L134 126L100 96L66 126Z', 'glue', '#c5473d'),
    path('Door', box(92, 140, 16, 28), 'glue', '#4a2c1a'), path('Windows', box(76, 132, 11, 12) + box(113, 132, 11, 12), 'glue', '#ffd45c'),
  ]),
  layer('Front', '#dcebf5', [path('Drift', 'M0 200V174Q30 160 66 176T140 180T200 164V200Z')]),
]);

export const reef = (): Project => design('Coral reef', ({ path, shape, layer }) => [
  layer('Light water', '#c5ecee', [shape('Fish', 'fish', 78, 62, 32, 18, 'glue', '#f2894b'), shape('Fish', 'fish', 116, 88, 26, 15, 'glue', '#f2c14b'), shape('Small fish', 'fish', 58, 92, 20, 11, 'glue', '#e2606b')], true),
  layer('Water', '#7ccad4', [path('Waves', 'M0 0H200V34Q186 46 170 36T138 38T104 36T70 40T36 36T0 42ZM0 200V150Q50 132 100 146T200 138V200Z')]),
  layer('Coral', '#e8745e', [path('Sand', 'M0 200V170Q60 158 120 168T200 162V200Z'), path('Branches', 'M30 172V134H22V112H29V127H34V96H42V122H48V106H55V130H42V180ZM146 182V128H137V108H144V121H150V90H158V116H165V98H172V124H158V182Z')]),
  layer('Seaweed', '#2f8f7c', [path('Ground', 'M0 200V182Q60 172 200 180V200Z'), path('Weed', 'M61 186Q50 166 60 150T58 114Q79 134 74 152T76 186ZM84 186Q77 170 84 158T82 132Q97 146 93 160T96 186ZM111 186Q102 166 110 148T107 108Q127 132 122 150T124 186Z')]),
  layer('Cave', '#1f4e5a', [path('Opening', 'M16 36Q24 18 52 23T108 18Q150 12 178 28Q190 46 182 72T180 122Q190 148 172 162Q150 172 128 179Q92 172 62 183Q34 170 19 156Q27 122 17 94T16 36Z', 'hole')], true),
]);

export const balloons = (): Project => design('Hot-air balloons', ({ path, shape, layer }) => {
  const balloon = (x: number, y: number, k: number, a: string, b: string) => {
    const q = (u: number, v: number) => `${(x + u * k).toFixed(1)} ${(y + v * k).toFixed(1)}`;
    return [path('Balloon', `M${q(0, -26)}C${q(18, -26)} ${q(24, -10)} ${q(20, 4)}C${q(17, 14)} ${q(9, 20)} ${q(6, 26)}H${(x - 6 * k).toFixed(1)}C${q(-9, 20)} ${q(-17, 14)} ${q(-20, 4)}C${q(-24, -10)} ${q(-18, -26)} ${q(0, -26)}Z`, 'glue', a),
      path('Stripe', `M${q(0, -26)}C${q(8, -20)} ${q(9, 8)} ${q(3, 26)}H${(x - 3 * k).toFixed(1)}C${q(-9, 8)} ${q(-8, -20)} ${q(0, -26)}Z`, 'glue', b), path('Basket', `M${q(-5, 30)}H${(x + 5 * k).toFixed(1)}V${(y + 38 * k).toFixed(1)}H${(x - 5 * k).toFixed(1)}Z`, 'glue', '#7a4a2b')];
  };
  return [
    layer('Sky', '#bfe3f2', [shape('Cloud', 'cloud', 20, 82, 40, 18, 'glue', '#ffffff'), shape('Cloud', 'cloud', 142, 32, 40, 18, 'glue', '#ffffff'), ...balloon(72, 60, 1.05, '#e4574c', '#ffd45c'), ...balloon(136, 84, 0.72, '#3f7fb5', '#ffffff')], true),
    layer('Far hills', '#8fc49a', [path('Hills', 'M0 200V134Q40 106 84 128T160 118T200 126V200Z')]),
    layer('Fields', '#5a9e6b', [path('Fields', 'M0 200V156Q60 134 110 150T200 144V200Z'), shape('House', 'house', 140, 126, 26, 34)]),
    layer('Front', '#2c6147', [path('Ground', 'M0 200V178Q60 166 120 176T200 170V200Z'), shape('Tree', 'tree', 14, 118, 40, 62), shape('Tree', 'tree', 158, 134, 30, 46)]),
  ];
});

export const rocket = (): Project => design('Rocket launch', ({ path, shape, layer }) => [
  layer('Glow', '#ffeeb8', [], true),
  layer('Space', '#232553', [
    ...stars([[26, 30, 7], [60, 24, 6], [150, 96, 7], [28, 112, 6], [48, 72, 6], [170, 124, 6], [120, 22, 6]]).map(([n, s, x, y, k]) => shape(n, s, x, y, k, k, 'hole')),
    shape('Planet', 'circle', 136, 32, 42, 42, 'glue', '#e58a5c'), path('Ring', 'M124 60Q156 58 190 40Q192 46 186 50Q158 68 126 66Q120 64 124 60Z', 'glue', '#ffd45c'),
    path('Rocket', 'M92 36C108 50 112 72 109 104H75C72 72 76 50 92 36Z', 'glue', '#f4f4f0'), path('Nose', 'M92 36C99 42 104 50 106.5 60H77.5C80 50 85 42 92 36Z', 'glue', '#d8483f'), path('Fins', 'M75 84L60 108V118L76 106ZM109 84L124 108V118L108 106Z', 'glue', '#d8483f'),
    path('Window', 'M84 76a8 8 0 1 0 16 0a8 8 0 1 0 -16 0Z', 'glue', '#5fb0d6'), path('Flame', 'M80 104H104Q106 122 92 140Q78 122 80 104Z', 'glue', '#ff9a3c'),
  ], true),
  layer('Smoke', '#8f8fc0', [path('Smoke', 'M0 200V158Q14 140 30 152Q38 132 58 142Q72 126 92 138Q112 126 126 142Q146 132 156 150Q174 140 186 156L200 152V200Z')]),
  layer('Moon ground', '#5a5b91', [path('Ground', 'M0 200V174Q50 156 100 166T200 164V200Z'), path('Craters', 'M40 180a9 4 0 1 0 18 0a9 4 0 1 0 -18 0ZM130 178a11 4.5 0 1 0 22 0a11 4.5 0 1 0 -22 0Z', 'hole')]),
  layer('Front', '#2f3064', [path('Rocks', 'M0 200V150L16 146L26 164L44 176L70 186L120 188L152 180L170 160L186 150L200 154V200Z')]),
]);

export const bunny = (): Project => design('Bunny meadow', ({ path, shape, layer }) => {
  const flower = (x: number, y: number, c: string) => [shape('Flower', 'flower', x, y, 17, 17, 'glue', c), shape('Flower center', 'circle', x + 6, y + 6, 5, 5, 'glue', '#ffd45c')];
  return [
    layer('Sky', '#cdeaf5', [shape('Sun', 'circle', 134, 28, 34, 34, 'glue', '#ffd45c'), shape('Cloud', 'cloud', 30, 34, 46, 21, 'glue', '#ffffff'), shape('Cloud', 'cloud', 92, 62, 32, 15, 'glue', '#ffffff')], true),
    layer('Far hills', '#a9d6a0', [path('Hills', 'M0 200V116Q48 84 100 108T200 98V200Z')]),
    layer('Meadow', '#74b871', [path('Meadow', 'M0 200V142Q60 116 110 128T200 136V200Z'), shape('Bunny', 'rabbit', 70, 92, 56, 76, 'glue', '#ffffff'), shape('Tree', 'tree', 154, 92, 36, 50)]),
    layer('Grass', '#3f8a55', [path('Ground', 'M0 200V168Q60 156 120 166T200 160V200Z'), shape('Grass', 'grass', 12, 150, 40, 24), shape('Grass', 'grass', 140, 144, 44, 24), ...flower(28, 170, '#f29bb2'), ...flower(92, 172, '#b79be0'), ...flower(150, 168, '#f29bb2')]),
  ];
});

export const owl = (): Project => design('Owl in the woods', ({ path, shape, layer }) => [
  layer('Glow', '#ffe9b0', [], true),
  layer('Dusk', '#46678a', [shape('Moon', 'circle', 104, 40, 52, 52, 'hole')], true),
  layer('Far trees', '#35506b', [path('Ground', 'M0 200V156Q100 142 200 156V200Z'), ...[[22, 88, 30, 84], [52, 104, 24, 64], [124, 106, 24, 62], [150, 92, 30, 80]].map(([x, y, w, h]) => shape('Pine', 'pine', x, y, w, h))]),
  layer('Branch', '#3b2a24', [
    path('Branch', 'M0 134Q60 142 100 138T200 128V142Q150 148 104 152T0 150Z'), path('Twigs', 'M150 134L168 104L174 107L160 136ZM34 140L22 116L28 113L44 140Z'),
    shape('Owl', 'owl', 72, 66, 52, 80, 'paper'), path('Chest', 'M98 100Q113 106 111 124Q108 137 98 139Q88 137 85 124Q83 106 98 100Z', 'glue', '#c79a6b'), path('Eyes', 'M79 88a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0 -17 0ZM100 88a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0 -17 0Z', 'glue', '#ffd45c'),
    path('Pupils', 'M83.5 88a4 4 0 1 0 8 0a4 4 0 1 0 -8 0ZM104.5 88a4 4 0 1 0 8 0a4 4 0 1 0 -8 0Z', 'glue', '#1d1512'), path('Beak', 'M94 94H102L98 102Z', 'glue', '#e58a3c'),
  ]),
  layer('Round window', '#1f3a34', [shape('Opening', 'circle', 18, 18, 164, 164, 'hole')], true),
]);
