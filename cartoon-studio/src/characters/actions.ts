/**
 * Biblioteca de acciones procedurales para rigs humanoides.
 * Cada acción recibe el tiempo local (s desde que empezó) y parámetros del JSON,
 * y devuelve una pose parcial que se mezcla sobre la pose por defecto.
 */
import { bump, clamp, ease, noise } from '../engine/anim';
import type { Face, Pose } from './rig';

export interface ActionOut {
  pose: Partial<Pose>;
  face?: Partial<Face>;
}
type Params = Record<string, number | string | boolean>;
export type ActionFn = (t: number, p: Params) => ActionOut;

const num = (p: Params, k: string, d: number) => (typeof p[k] === 'number' ? (p[k] as number) : d);
const breath = (t: number, amp = 4) => Math.sin(t * 2.2) * amp;

export const walkCycle = (t: number, speed: number, stride = 1): Partial<Pose> => {
  const ph = t * Math.PI * 2 * 1.7 * speed;
  const s = Math.sin(ph);
  const c = Math.cos(ph);
  return {
    hipR: s * 17 * stride,
    hipL: -s * 17 * stride,
    kneeR: Math.max(0, -c) * 26 * stride + 3,
    kneeL: Math.max(0, c) * 26 * stride + 3,
    bob: -Math.abs(c) * 12 * stride + 6,
    shoulderR: -8 - s * 16 * stride,
    shoulderL: -8 + s * 16 * stride,
    elbowR: 18 + Math.max(0, s) * 14,
    elbowL: 18 + Math.max(0, -s) * 14,
    lean: 3 * stride,
    headTilt: s * 2,
    x: s * 3,
  };
};

export const ACTIONS: Record<string, ActionFn> = {
  idle: (t) => ({
    pose: {
      bob: breath(t),
      headTilt: noise(t * 0.4, 1) * 3,
      shoulderR: -9 + breath(t, 1.5),
      shoulderL: -9 + breath(t, 1.5),
    },
  }),

  /** Brazos en jarra / manos en el delantal: cansancio al final del día. */
  restHands: (t) => ({
    pose: {
      bob: breath(t, 5),
      shoulderR: -32,
      elbowR: 95,
      wristR: 10,
      shoulderL: -32,
      elbowL: 95,
      wristL: 10,
      headTilt: noise(t * 0.4, 2) * 3,
    },
  }),

  /** Limpiar la plancha frotando en círculos con un trapo. */
  clean: (t, p) => {
    const sp = num(p, 'speed', 1);
    const ph = t * Math.PI * 2 * 1.6 * sp;
    return {
      pose: {
        lean: 9 + Math.sin(ph) * 2,
        x: Math.sin(ph) * 8,
        bob: Math.abs(Math.sin(ph)) * 5 + 6,
        headUp: -0.55,
        headTilt: 4 + Math.sin(ph) * 2.5,
        shoulderR: -38 + Math.sin(ph) * 18,
        elbowR: 72 + Math.cos(ph) * 22,
        wristR: -20,
        shoulderL: -30,
        elbowL: 70,
        wristL: -10,
        handL: 'open',
      },
      face: { pupilY: 0.7, pupilX: 0.2 },
    };
  },

  /** Contar monedas: la mano derecha pasa monedas a la izquierda; la cabeza asiente en cada una. */
  count: (t, p) => {
    const per = num(p, 'period', 0.75);
    const k = (t % per) / per;
    const move = Math.sin(k * Math.PI);
    const nod = bump(t % per, per * 0.55, 0.05, 0.15);
    return {
      pose: {
        lean: 7,
        bob: breath(t, 2) + 5,
        headUp: -0.6 + nod * -0.15,
        headTilt: -3 + nod * 4,
        shoulderR: -36 + move * 10,
        elbowR: 88 + move * 26,
        wristR: -10,
        shoulderL: -26,
        elbowL: 98,
        wristL: -20,
        handL: 'open',
        handR: 'grip',
      },
      face: { pupilY: 0.8, pupilX: -0.15 },
    };
  },

  walk: (t, p) => ({ pose: walkCycle(t, num(p, 'speed', 1), num(p, 'stride', 1)) }),

  /** Caminar hacia atrás con miedo, brazos al frente para protegerse. */
  backstep: (t, p) => {
    const w = walkCycle(t, -num(p, 'speed', 0.7), 0.8);
    return {
      pose: {
        ...w,
        lean: -9,
        shoulderR: -34 + noise(t * 3, 4) * 6,
        elbowR: 168,
        wristR: -10,
        shoulderL: -34 + noise(t * 3, 5) * 6,
        elbowL: 168,
        wristL: -10,
        handR: 'open',
        handL: 'open',
        headUp: -0.15,
        tremble: 0.6,
      },
    };
  },

  /** Estirar el brazo derecho hacia el apagador / un objeto. */
  reach: (t, p) => {
    const h = num(p, 'height', 0.5); // 0 abajo .. 1 arriba
    const k = ease('out', clamp(t / 0.35));
    return {
      pose: {
        bob: breath(t, 2),
        lean: -3 * k,
        shoulderR: (-20 - 80 * h) * k + -10 * (1 - k),
        elbowR: 20 * (1 - k) + 6,
        wristR: -25 * k,
        handR: 'point',
        headTurn: 0.35 * k,
        headUp: (h - 0.5) * 0.6 * k,
      },
    };
  },

  /** Presionar el apagador: pequeño golpe de mano al final del alcance. */
  flipSwitch: (t, p) => {
    const r = ACTIONS.reach(t, { height: num(p, 'height', 0.6) }).pose;
    const press = bump(t, 0.4, 0.06, 0.12);
    return {
      pose: { ...r, shoulderR: (r.shoulderR ?? 0) - press * 8, wristR: -25 - press * 25 },
    };
  },

  /** Hablar por teléfono (auricular en la oreja derecha). */
  phone: (t) => ({
    pose: {
      bob: breath(t, 3),
      shoulderR: -100,
      elbowR: -115,
      wristR: 0,
      headTilt: 9 + noise(t * 0.6, 3) * 2,
      shoulderL: -24,
      elbowL: 88,
      wristL: 15,
      handL: 'relaxed',
    },
  }),

  /** Teléfono en la oreja pero paralizada: rígida, la mano tiembla. */
  phoneFrozen: (t) => ({
    pose: {
      shoulderR: -100,
      elbowR: -115,
      headTilt: 4,
      shoulderL: -14,
      elbowL: 30,
      handL: 'open',
      squash: 1.02,
      tremble: 0.9,
      bob: -4,
    },
  }),

  /** Bajar el auricular y mirarlo. */
  lookAtReceiver: (t) => {
    const k = ease('inOut', clamp(t / 0.8));
    return {
      pose: {
        shoulderR: -100 + 60 * k,
        elbowR: -115 + 20 * k + 150 * k,
        wristR: -30 * k,
        headTilt: 9 - 14 * k,
        headTurn: 0.35 * k,
        headUp: -0.25 * k,
        shoulderL: -24,
        elbowL: 88,
        tremble: 0.6,
        lean: 4 * k,
      },
    };
  },

  /** Mirar hacia abajo siguiendo el cable. */
  lookDown: (t) => ({
    pose: { headUp: -0.8, lean: 10, bob: 6, tremble: 0.5, shoulderR: -30, elbowR: 100, shoulderL: -24, elbowL: 92 },
    face: { pupilY: 1 },
  }),

  /** Sobresalto: anticipación, salto con brazos arriba y aterrizaje. */
  startle: (t) => {
    const up = t < 0.08 ? -t / 0.08 * 0.3 : t < 0.55 ? Math.sin(((t - 0.08) / 0.47) * Math.PI) : 0;
    const land = t >= 0.55 ? bump(t, 0.55, 0.03, 0.12) : 0;
    const arms = ease('out', clamp((t - 0.05) / 0.15));
    return {
      pose: {
        jump: -up * 110,
        squash: 1 + up * 0.08 - land * 0.1 + (t < 0.08 ? -0.06 : 0),
        shoulderR: -10 - 130 * arms,
        elbowR: 50 * arms,
        shoulderL: -10 - 130 * arms,
        elbowL: 50 * arms,
        handR: 'open',
        handL: 'open',
        kneeR: up * 25,
        kneeL: up * 25,
        tremble: 0.3,
      },
    };
  },

  /** Paralizada de miedo con las manos temblando a la altura del pecho. */
  frozen: (t) => ({
    pose: {
      shoulderR: -22,
      elbowR: 150,
      wristR: -10,
      shoulderL: -22,
      elbowL: 150,
      wristL: -10,
      handR: 'open',
      handL: 'open',
      squash: 1.02,
      tremble: 1,
      bob: -4,
    },
  }),

  /** Manos a las mejillas (grito ahogado). */
  handsOnCheeks: (t) => ({
    pose: {
      shoulderR: -26,
      elbowR: 176,
      wristR: -10,
      shoulderL: -26,
      elbowL: 176,
      wristL: -10,
      handR: 'open',
      handL: 'open',
      lean: -5,
      tremble: 0.8,
    },
  }),

  /** Soltar algo: el brazo cae rápido y la mano se abre. */
  drop: (t) => {
    const k = ease('out', clamp(t / 0.25));
    return {
      pose: {
        shoulderR: -100 + 90 * k,
        elbowR: -115 + 135 * k,
        handR: 'open',
        shoulderL: -50,
        elbowL: 125,
        handL: 'open',
        headTilt: 0,
        tremble: 0.9,
        lean: -4 * k,
      },
    };
  },

  /** Agacharse/encogerse ante un golpe. */
  flinch: (t) => {
    const k = bump(t, 0, 0.05, 0.35);
    return {
      pose: {
        squash: 1 - k * 0.08,
        bob: k * 25,
        shoulderR: -20,
        elbowR: 155,
        shoulderL: -20,
        elbowL: 155,
        handR: 'fist',
        handL: 'fist',
        lean: -6,
        headUp: -0.3 * k,
        tremble: 0.7,
      },
    };
  },

  /** De pie sosteniendo el farol a un lado, un poco adelantado. */
  holdLantern: (t, p) => {
    const raise = num(p, 'raise', 0); // 0 a la cadera .. 1 a la altura de la cara
    return {
      pose: {
        bob: breath(t, 3),
        headTilt: noise(t * 0.4, 1) * 3,
        shoulderR: -12 - raise * 68 + Math.sin(t * 1.3) * 2,
        elbowR: -6 - raise * 80,
        wristR: 0,
        shoulderL: -9 + breath(t, 1.5),
        elbowL: 12,
      },
    };
  },

  /** Caminar con el farol: el brazo del farol se mantiene firme mientras el otro se balancea. */
  walkLantern: (t, p) => {
    const w = walkCycle(t, num(p, 'speed', 0.8), num(p, 'stride', 0.9));
    return {
      pose: { ...w, shoulderR: -13 + Math.sin(t * 6) * 3, elbowR: -8, wristR: 0, lean: 2 },
    };
  },

  /** Advertir con el índice en alto, serio. */
  warn: (t) => {
    const k = ease('out', clamp(t / 0.3));
    const shake = Math.sin(t * 9) * 4 * k;
    return {
      pose: {
        bob: breath(t, 2),
        lean: -2,
        shoulderL: -9 - 50 * k + shake,
        elbowL: 10 - 112 * k,
        wristL: 0,
        handL: 'point',
        headTilt: -4 + noise(t * 0.6, 4) * 2,
        headUp: -0.1,
      },
    };
  },

  /** Empujar una losa pesada hacia un lado: inclinado, brazos estirados hacia abajo, esfuerzo rítmico. */
  pushSlab: (t) => {
    const heave = (Math.sin(t * 4.2) + 1) / 2;
    return {
      pose: {
        lean: 12 + heave * 5,
        bob: 50 + heave * 10,
        x: heave * 14,
        kneeR: 26,
        kneeL: 34,
        hipR: 14,
        hipL: -18,
        shoulderR: -72 - heave * 6,
        elbowR: 14,
        wristR: -40,
        shoulderL: 52 - heave * 6,
        elbowL: -12,
        wristL: 40,
        armLFront: 1,
        handR: 'open',
        handL: 'open',
        headUp: -0.35,
        headTilt: 8,
        tremble: 0.35,
      },
      face: { jaw: 0, teeth: 1, lidR: 0.45, lidL: 0.45, browR: -0.8, browL: -0.8, browAngleR: -14, browAngleL: -14, mood: -0.4 },
    };
  },

  /** Auricular de teléfono de campo en la oreja (proporciones de los caballeros). */
  /**
   * Colgar el teléfono: el auricular baja de la oreja a la horquilla (0–0,55 s), golpe seco al
   * apoyarlo (0,55 s: ahí suenan el «clac» y el cambio de estado del teléfono) y la mano se queda
   * un instante sobre el aparato. El compilador sincroniza estado y sonido (beat "hangUp").
   * params: height (0 abajo .. 1 arriba, altura de la horquilla; 0,45 por defecto).
   */
  hangUp: (t, p) => {
    const h = num(p, 'height', 0.45);
    const k = ease('inOut', clamp(t / 0.55));
    const press = bump(t, 0.55, 0.04, 0.14);
    const shR = -100 + (-100 - (-20 - 80 * h)) * -k;
    return {
      pose: {
        bob: breath(t, 2) + press * 6,
        lean: -4 * k,
        shoulderR: shR - press * 6,
        elbowR: -115 + 135 * k,
        wristR: -20 * k - press * 15,
        handR: 'grip',
        headTilt: 9 * (1 - k),
        headTurn: 0.3 * k,
        headUp: (h - 0.5) * 0.5 * k,
        shoulderL: -20,
        elbowL: 60,
      },
    };
  },

  handset: (t) => ({
    pose: {
      bob: breath(t, 3),
      shoulderR: -125,
      elbowR: -120,
      wristR: 0,
      headTilt: 7 + noise(t * 0.6, 3) * 2,
      shoulderL: -12,
      elbowL: 20,
    },
  }),

  handsetFrozen: (t) => ({
    pose: {
      shoulderR: -125,
      elbowR: -120,
      headTilt: 3,
      shoulderL: -16,
      elbowL: 120,
      handL: 'open',
      squash: 1.02,
      tremble: 0.9,
      bob: -4,
    },
  }),

  /** Teléfono en la oreja y gritando, inclinado hacia delante (hacia el agujero). */
  shout: (t) => ({
    pose: {
      shoulderR: -125,
      elbowR: -120,
      wristR: 0,
      shoulderL: -40,
      elbowL: 60,
      handL: 'open',
      lean: 8 + Math.sin(t * 3) * 2,
      bob: 10,
      headUp: -0.35,
      headTilt: 6,
      tremble: 0.5,
    },
  }),

  /** Descender escalones: el cuerpo baja en pasos cortos (el set tapa las piernas). */
  descend: (t, p) => {
    const w = walkCycle(t, num(p, 'speed', 0.6), 0.6);
    return {
      pose: { ...w, shoulderR: -30, elbowR: -26, wristR: 0, headUp: -0.45, lean: 3, bob: (w.bob ?? 0) + Math.abs(Math.sin(t * 6.4)) * 16 },
      face: { pupilY: 0.8 },
    };
  },

  /** Mirar por la mirilla: mano abierta sobre la puerta, cuerpo inclinado, un ojo entrecerrado. */
  peephole: (t) => {
    const k = ease('out', clamp(t / 0.5));
    return {
      pose: {
        lean: 9 * k,
        bob: 8 * k + breath(t, 1.5),
        kneeR: 6,
        kneeL: 4,
        shoulderR: -10 - 92 * k,
        elbowR: 12 + 4 * k,
        wristR: -55 * k,
        handR: 'open',
        shoulderL: -16,
        elbowL: 120,
        handL: 'fist',
        headTilt: -6 * k,
        headUp: 0.08,
        tremble: 0.25,
      },
      face: { lidL: 1 - 0.75 * k, pupilX: 0.6 * k },
    };
  },

  /** Taparse la boca para no gritar. */
  handOverMouth: (t) => {
    const k = ease('out', clamp(t / 0.22));
    return {
      pose: {
        shoulderR: -10 - 34 * k,
        elbowR: 20 + 158 * k,
        wristR: -30 * k,
        handR: 'open',
        shoulderL: -16,
        elbowL: 20 + 100 * k,
        handL: 'fist',
        lean: -5 * k,
        headUp: -0.1 * k,
        tremble: 0.7,
      },
    };
  },

  /** Espalda contra la puerta, brazos abiertos atrás, temblando. */
  backAgainstDoor: (t) => {
    const k = ease('out', clamp(t / 0.3));
    return {
      pose: {
        shoulderR: -10 - 34 * k,
        elbowR: 12 - 30 * k,
        shoulderL: -10 - 34 * k,
        elbowL: 12 - 30 * k,
        handR: 'open',
        handL: 'open',
        armRFront: 0,
        armLFront: 0,
        lean: -5 * k,
        bob: Math.sin(t * 9) * 2,
        headUp: 0.18 * k,
        tremble: 0.9,
      },
    };
  },

  /** Acercarse a leer algo de cerca, con la mano en el pecho. */
  leanIn: (t) => {
    const k = ease('inOut', clamp(t / 0.8));
    return {
      pose: {
        lean: 8 * k,
        bob: 6 * k + breath(t, 1.5),
        shoulderL: -16,
        elbowL: 135,
        handL: 'relaxed',
        shoulderR: -14,
        elbowR: 40,
        headTilt: -5 * k,
        headUp: 0.05,
        tremble: 0.3,
      },
    };
  },

  /** Abrazarse a sí misma (frío, miedo contenido). */
  hugSelf: (t) => ({
    pose: {
      shoulderR: -18,
      elbowR: 128,
      wristR: 10,
      shoulderL: -18,
      elbowL: 128,
      wristL: 10,
      handR: 'relaxed',
      handL: 'relaxed',
      bob: breath(t, 3),
      headTilt: noise(t * 0.5, 4) * 4,
      tremble: 0.45,
    },
  }),

  /**
   * Recoger un objeto (del piso, una mesa o un poste). Se agacha, agarra a los 0,45 s y lo trae
   * al pecho. El compilador (beat "pickUp") pasa el objeto del set a la mano en ese instante.
   * params: height (0 piso .. 1 arriba; 0,15 por defecto).
   */
  pickUp: (t, p) => {
    const h = num(p, 'height', 0.15);
    const down = ease('inOut', clamp(t / 0.45));
    const up = ease('inOut', clamp((t - 0.45) / 0.45));
    const k = down * (1 - up);
    const low = 1 - h;
    return {
      pose: {
        bob: breath(t, 2) + 46 * low * k,
        lean: 20 * low * k + 4 * up,
        kneeR: 30 * low * k,
        kneeL: 26 * low * k,
        shoulderR: (-20 - 80 * h) * k + -62 * up + -8 * (1 - down),
        elbowR: 12 * k + -72 * up,
        wristR: -20 * k + -10 * up,
        handR: t < 0.4 ? 'open' : 'grip',
        armRFront: 1,
        headUp: -0.5 * low * k - 0.25 * up,
        headTurn: 0.2 * k,
      },
      face: { pupilY: 0.6 * (k + up) },
    };
  },

  /**
   * Colocar o dejar lo que tiene en la mano (sobre el piso, una mesa, un poste). Suelta a los 0,5 s.
   * El compilador (beat "place") pasa el objeto de la mano al set en ese instante.
   * params: height (0 piso .. 1 arriba; 0,4 por defecto).
   */
  place: (t, p) => {
    const h = num(p, 'height', 0.4);
    const out = ease('inOut', clamp(t / 0.5));
    const back = ease('inOut', clamp((t - 0.6) / 0.45));
    const k = out * (1 - back);
    const low = Math.max(0, 0.5 - h) * 2;
    return {
      pose: {
        bob: breath(t, 2) + 36 * low * k,
        lean: 8 * k + 14 * low * k,
        kneeR: 24 * low * k,
        kneeL: 20 * low * k,
        shoulderR: -62 * (1 - out) + (-20 - 80 * h) * k - 8 * back,
        elbowR: -72 * (1 - out) + 10 * k + 18 * back,
        wristR: -10 * k,
        handR: t < 0.5 ? 'grip' : 'open',
        armRFront: 1,
        headUp: (h - 0.6) * 0.8 * k,
      },
    };
  },

  /**
   * Atar algo (un pañuelo, una cuerda) a la altura de las manos con las dos manos: vueltas
   * cortas y un tirón final a los 1,4 s. El compilador (beat "place" con action "tie") deja el
   * objeto en su sitio al empezar y cambia su estado (p. ej. "atado") en el tirón.
   * params: height (0 piso .. 1 arriba; 0,55 por defecto).
   */
  tie: (t, p) => {
    const h = num(p, 'height', 0.55);
    // las manos llegan (0–0,35 s), dan vueltas, tiran (1,4 s) y vuelven a reposo (1,7–2,2 s)
    const k = ease('out', clamp(t / 0.35)) * (1 - ease('inOut', clamp((t - 1.7) / 0.5)));
    const loop = t < 1.3 ? Math.sin(t * 13) * k : 0;
    const pull = bump(t, 1.4, 0.06, 0.18);
    const sh = (-20 - 80 * h) * k;
    return {
      pose: {
        bob: breath(t, 2),
        lean: 6 * k - pull * 4,
        shoulderR: sh + loop * 6 + pull * 10,
        elbowR: 40 * k + loop * 10 + pull * 16,
        wristR: loop * 18,
        // el brazo izquierdo usa ángulos espejados (ver pushSlab): mismas manos hacia delante
        shoulderL: -sh - loop * 6 - pull * 10,
        elbowL: -40 * k + loop * 10 - pull * 16,
        wristL: -loop * 18,
        handR: 'grip',
        handL: 'grip',
        armRFront: 1,
        armLFront: 1,
        headUp: (h - 0.65) * 0.7 * k,
      },
      face: { pupilY: 0.3 * k },
    };
  },

  /**
   * Examinar de cerca lo que sostiene (un papel, una foto): lo sube a la altura de la cara y lo
   * mira. Para leer una comanda, una carta o una fotografía.
   */
  examine: (t) => {
    const k = ease('out', clamp(t / 0.5));
    return {
      pose: {
        bob: breath(t, 2),
        lean: 4 * k,
        shoulderR: -40 - 52 * k,
        elbowR: -40 - 62 * k,
        wristR: -12 * k + noise(t * 0.7, 21) * 3,
        handR: 'grip',
        armRFront: 1,
        headUp: -0.12 * k,
        headTurn: 0.28 * k,
        headTilt: 4 * k + noise(t * 0.4, 5) * 2,
      },
      face: { pupilY: 0.4 * k, pupilX: 0.35 * k },
    };
  },

  /** Asomarse hacia abajo con cautela (sosteniendo algo en la mano derecha). */
  peer: (t) => ({
    pose: {
      lean: 14,
      bob: 30,
      kneeR: 18,
      kneeL: 18,
      headUp: -0.7,
      shoulderR: -36,
      elbowR: -10,
      shoulderL: -30,
      elbowL: 120,
      handL: 'open',
      tremble: 0.3,
      headTilt: noise(t * 0.5, 9) * 3,
    },
    face: { pupilY: 1 },
  }),
};

export function runAction(name: string, t: number, params: Params = {}): ActionOut {
  const fn = ACTIONS[name];
  if (!fn) throw new Error(`Acción desconocida: ${name}`);
  return fn(t, params);
}
