import {
  Background,
  BackgroundVariant,
  Controls,
  ReactFlow,
  useReactFlow,
  useStore,
  ViewportPortal,
  type NodeChange,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { ChevronDown, CircleHelp } from "lucide-react";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type PointerEvent,
} from "react";
import {
  ajustar,
  LADO_MINIMO_M,
  type Borde,
} from "@/dominio/modelo/ambientes";
import type { Id } from "@/dominio/modelo/tipos";
import {
  cablear,
  type ConductorEnDucto,
} from "@/dominio/planofacil/cableado";
import {
  distanciaATraza,
  largoDeTraza,
  puntoALo,
  puntoMasCercano,
  type Traza,
} from "@/dominio/planofacil/geometria";
import {
  ambienteDelPunto,
  circuitoDelPunto,
  metrar,
} from "@/dominio/planofacil/metrado";
import { copiar } from "@/dominio/planofacil/copiar";
import { MODULOS_MAX } from "@/dominio/planofacil/operaciones";
import { contarTeclas, sumarTecla } from "@/dominio/planofacil/teclas";
import { catalogoEfectivo } from "@/dominio/catalogo/catalogo";
import { energizar } from "@/dominio/planofacil/prueba";
import { calcularConsumo, consumoEnVivo } from "@/dominio/planofacil/consumo";
import { tiposDelResumen } from "@/dominio/planofacil/resumen";
import type {
  DuctoPF,
  PlanoFacil,
  TipoPunto,
  TipoSilueta,
  Vertice,
} from "@/dominio/planofacil/tipos";
import { formatear } from "@/dominio/util/numeros";
import {
  actualizarAmbientePF,
  actualizarPuntoPF,
  actualizarSiluetaPF,
  agregarAmbientePF,
  agregarPuntoEnDuctoPF,
  agregarSiluetaPF,
  fusionarInterruptoresPF,
  fusionarTomasPF,
  insertarVerticePF,
  moverAmbienteDelPlano,
  moverPuntoAlDuctoPF,
  moverElementosPF,
  moverVerticePF,
  pegarPF,
  ponerTeclasPF,
  quitarVerticePF,
  rotarSiluetasPF,
  unirPuntosPF,
  type VariantePF,
} from "@/estado/accionesPlanoFacil";
import { useAnalisis } from "@/estado/analisis";
import {
  usePlanoFacilStore,
  type SeleccionPF,
} from "@/estado/planoFacilStore";
import { useProyectoStore } from "@/estado/proyectoStore";
import { useUiStore } from "@/estado/uiStore";
import { cx } from "@/ui/cx";
import { COLOR_DE_AMBIENTE } from "../plano/plano";
import {
  AmbienteLienzo,
  BarraDeEscala,
  GuiasDeIman,
  type AmbienteRF,
} from "../sandbox/AmbienteLienzo";
import { ContextoAmbientes } from "../sandbox/ambientes";
import {
  useAmbientesDeFondo,
  type GuardadoDeAmbientes,
} from "../sandbox/useAmbientesDeFondo";
import { coloresDe } from "../sandbox/simbolos";
import { ConsumoEnVivoPF } from "./ConsumoEnVivoPF";
import { DuctosPF, type DuctoDibujado } from "./DuctosPF";
import { MenuArtefactos } from "./MenuArtefactos";
import {
  agregarDesdePaleta,
  circuitoPara,
  codigoPF,
  COLOR_SIN_CIRCUITO,
  coloresPF,
  comoAmbiente,
  ESCALA_PF,
  ETIQUETA_SILUETA,
  GRILLA_PF,
  LADO_MINIMO_SILUETA_M,
  medidasDe,
  LADO_PUNTO,
  MIME_PF,
  MIME_SILUETA,
  MIME_VARIANTE,
  nombreDePunto,
  palancasDe,
} from "./planofacil";
import { borrarYAvisar } from "./seleccion";
import { PuntoLienzo, type PuntoRF } from "./PuntoLienzo";
import { SiluetaLienzo, type SiluetaRF } from "./SiluetaLienzo";
import { manijas, muestrear, recortar } from "./trazado";

type NodoDelLienzo = PuntoRF | AmbienteRF | SiluetaRF;

const TIPOS_DE_NODO = {
  punto: PuntoLienzo,
  ambiente: AmbienteLienzo,
  silueta: SiluetaLienzo,
};
/** A cuántos píxeles de un ducto se considera que algo cae encima. */
const CERCA_DE_UN_DUCTO_PX = 10;
/** Lo mínimo que tiene que medir en pantalla cada hueco entre manijas de un ducto. */
const HUECO_DE_MANIJA_PX = 12;

type Destino = { clase: "punto" | "ducto"; id: Id } | null;
type CajaDeSilueta = { id: Id; cx: number; cy: number; w: number; h: number };
/** Por debajo de este zoom los rótulos no se leen y solo ensucian: se ocultan. */
const ZOOM_SIN_ROTULOS = 0.5;
const cm = (m: number): number => Math.round(m * 100) / 100;
/** Cuánto se corre cada copia pegada respecto de la anterior, en metros. */
const CORRIMIENTO_AL_PEGAR_M = 0.3;

/** Ctrl+C: guarda lo elegido. Devuelve el motivo si no se puede copiar. */
function copiarElegido(): string | null {
  const estado = usePlanoFacilStore.getState();
  const pf = useProyectoStore.getState().proyecto?.planoFacil;
  if (!pf || estado.seleccionados.length === 0) return null;
  const r = copiar(pf, estado.seleccionados);
  if (!r.ok) return r.motivo;
  estado.guardarCopia(r.copiado);
  return r.omitidos.length > 0 ? r.omitidos.join(" ") : null;
}


/** Ctrl+V: pega lo copiado, cada vez un poco más corrido, y lo deja elegido. */
function pegarCopia() {
  const estado = usePlanoFacilStore.getState();
  const copia = estado.portapapeles;
  if (!copia) return;
  const corrimiento = CORRIMIENTO_AL_PEGAR_M * estado.contarPegada();
  const pegados = pegarPF(copia.copiado, { x: corrimiento, y: corrimiento });
  if (pegados.length > 0) estado.seleccionarVarios(pegados);
}

/** Los ambientes del Plano Fácil se guardan en el plano, no en los ambientes del proyecto. */
const GUARDADO: GuardadoDeAmbientes = {
  mover: (id, a, _deltaM, _fijados, conContenido) =>
    moverAmbienteDelPlano(id, a, conContenido),
  medir: (cambios) => {
    for (const [id, r] of Object.entries(cambios)) {
      actualizarAmbientePF(id, (a) => {
        if (r.x !== undefined) a.x = r.x;
        if (r.y !== undefined) a.y = r.y;
        if (r.anchoM !== undefined) a.anchoM = r.anchoM;
        if (r.largoM !== undefined) a.largoM = r.largoM;
      });
    }
  },
};

const ambienteElegido = (): Id | null => {
  const s = usePlanoFacilStore.getState().seleccion;
  return s?.clase === "ambiente" ? s.id : null;
};
const elegirAmbiente = (id: Id | null) => {
  if (id) usePlanoFacilStore.getState().seleccionar({ clase: "ambiente", id });
  else if (ambienteElegido()) usePlanoFacilStore.getState().seleccionar(null);
};

const AYUDA = {
  elegir:
    "Arrastrá un punto para moverlo. Clic en un punto, un ducto o el nombre de un ambiente para ver y cambiar sus datos. Ctrl+clic suma más elementos para moverlos, copiarlos o borrarlos juntos. Suprimir borra; Ctrl+C y Ctrl+V copian con sus datos. Un interruptor soltado sobre otro forma una caja de varias teclas.",
  ducto:
    "Clic en un punto y después en otro para unirlos con un ducto. Seguí haciendo clic para encadenar tramos; Esc corta la cadena.",
  ambiente:
    "Arrastrá sobre el fondo para dibujar un ambiente. Los que ya están se mueven con lo que tienen adentro (con Shift, solos) y se agrandan desde los bordes. Alt apaga el imán.",
  probar:
    "Clic en un interruptor para mover su palanca; los de varios efectos tienen un botón por tecla. Clic en un tomacorriente para prender lo que tiene enchufado. Los cables con corriente se iluminan, del medidor y el tablero hasta cada boca o toma y de vuelta por el neutro.",
};

/** Vacío y compartido, para no cambiar de identidad en cada dibujo. */
const SIN_NADA: ReadonlySet<string> = new Set();

/** El lienzo del Plano Fácil. El plano guardado es la verdad; acá solo vive lo que dura un arrastre. */
export function LienzoPlanoFacil({ pf }: { pf: PlanoFacil }) {
  const { norma, proyecto, calculo } = useAnalisis();
  const flujo = useReactFlow();
  const herramienta = usePlanoFacilStore((s) => s.herramienta);
  const seleccion = usePlanoFacilStore((s) => s.seleccion);
  const seleccionados = usePlanoFacilStore((s) => s.seleccionados);
  /** Lo elegido, por clase e id: "punto:abc". */
  const elegidos = useMemo(
    () => new Set(seleccionados.map((s) => `${s.clase}:${s.id}`)),
    [seleccionados],
  );
  const ductosElegidos = useMemo(
    () => new Set(seleccionados.flatMap((s) => (s.clase === "ducto" ? [s.id] : []))),
    [seleccionados],
  );
  const unoSolo = seleccionados.length === 1;
  const desde = usePlanoFacilStore((s) => s.desde);
  const aviso = usePlanoFacilStore((s) => s.aviso);
  const vista = usePlanoFacilStore((s) => s.vista);
  const palancas = usePlanoFacilStore((s) => s.palancas);
  const tomasPrendidas = usePlanoFacilStore((s) => s.tomas);
  const menuArtefactos = usePlanoFacilStore((s) => s.menuArtefactos);
  const ayudaAbierta = usePlanoFacilStore((s) => s.ayudaAbierta);
  const tema = useUiStore((s) => s.tema);
  const { seleccionar, alternarSeleccion, salirDe, avisar } =
    usePlanoFacilStore.getState();
  /** Con Ctrl y la herramienta Elegir se suma a lo elegido; si no, lo reemplaza. */
  const elegir = (s: SeleccionPF, varios: boolean) =>
    varios && herramienta === "elegir" ? alternarSeleccion(s) : seleccionar(s);
  const zoom = useStore((s) => s.transform[2]);
  const lejos = zoom < ZOOM_SIN_ROTULOS;
  const tipos = useMemo(() => tiposDelResumen(norma), [norma]);

  useEffect(() => {
    const alApretar = (e: KeyboardEvent) => {
      const estado = usePlanoFacilStore.getState();
      const escribiendo =
        e.target instanceof HTMLElement &&
        (e.target.isContentEditable ||
          ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName));
      if (escribiendo) return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const tecla = e.key.toLowerCase();
        if (tecla === "c") {
          const motivo = copiarElegido();
          if (motivo) estado.avisar(motivo);
        } else if (tecla === "v") {
          e.preventDefault();
          pegarCopia();
        }
        // Con Ctrl, las demás teclas son de otros atajos (Ctrl+R recarga, Ctrl+Z deshace).
        return;
      }
      if (e.key === "Escape") {
        if (estado.menuArtefactos) estado.abrirArtefactos(null);
        else if (estado.desde) estado.salirDe(null);
        else estado.seleccionar(null);
      } else if (e.key === "r" || e.key === "R") {
        const siluetas = estado.seleccionados.filter((s) => s.clase === "silueta");
        if (siluetas.length > 0) rotarSiluetasPF(siluetas.map((s) => s.id));
      } else if (e.key === "Delete" || e.key === "Backspace") {
        const aBorrar = estado.seleccionados.filter((s) => s.clase !== "cable");
        if (aBorrar.length === 0) return;
        borrarYAvisar(aBorrar);
      }
    };
    window.addEventListener("keydown", alApretar);
    return () => window.removeEventListener("keydown", alApretar);
  }, []);

  const ambientes = useMemo(
    () => Object.values(pf.ambientes).map(comoAmbiente),
    [pf.ambientes],
  );
  const fondo = useAmbientesDeFondo({
    ambientes,
    escala: ESCALA_PF,
    editando: herramienta === "ambiente",
    elegido: seleccion?.clase === "ambiente" ? seleccion.id : null,
    leerElegido: ambienteElegido,
    alElegir: elegirAmbiente,
    conManijas: true,
    colores: COLOR_DE_AMBIENTE,
    avisar,
    guardar: GUARDADO,
  });

  const puntos = useMemo(() => Object.values(pf.puntos), [pf.puntos]);
  const colores = useMemo(() => coloresPF(pf), [pf]);
  const tramos = useMemo(() => metrar(pf, tipos), [pf, tipos]);
  const cableado = useMemo(() => cablear(pf, tipos), [pf, tipos]);
  const tinta = useMemo(() => coloresDe(norma).funcion, [norma]);
  /** Al probar: qué se prende y por qué cables corre la corriente. */
  const energia = useMemo(
    () =>
      herramienta === "probar"
        ? energizar(pf, tramos, cableado, palancas, tomasPrendidas)
        : null,
    [herramienta, pf, tramos, cableado, palancas, tomasPrendidas],
  );
  const encendidas = energia?.encendidas ?? SIN_NADA;
  const tomasConCorriente = energia?.tomas ?? SIN_NADA;
  const catalogo = useMemo(() => catalogoEfectivo(proyecto), [proyecto]);
  const nombreDeAparato = useMemo(
    () => new Map(catalogo.map((a) => [a.id, a.nombre])),
    [catalogo],
  );
  /** Al probar: cuánto consume ahora lo prendido, con los datos de la calculadora. */
  const enVivo = useMemo(
    () =>
      energia
        ? consumoEnVivo(
            calcularConsumo(pf, catalogo, proyecto.opciones.fpPorDefecto),
            energia.encendidas,
            energia.tomas,
            pf.consumo?.precioKWh,
          )
        : null,
    [energia, pf, catalogo, proyecto.opciones.fpPorDefecto],
  );
  const ambienteDe = useMemo(
    () =>
      Object.fromEntries(puntos.map((p) => [p.id, ambienteDelPunto(pf, p)])),
    [pf, puntos],
  );
  /** Centro de lo que se está arrastrando (puntos y siluetas), en unidades del lienzo; al soltar pasa al plano. */
  const [arrastre, setArrastre] = useState<
    Record<Id, { x: number; y: number }>
  >({});
  /** Adónde va a caer lo que se arrastra: un toma sobre otro, o un punto sobre un ducto. */
  const [destino, setDestino] = useState<Destino>(null);
  /** El quiebre de un ducto que se está arrastrando. `nuevo`: salió de una manija y todavía no existe. */
  const [doblando, setDoblando] = useState<{
    ductoId: Id;
    indice: number;
    nuevo: boolean;
    punto: Vertice;
    movio: boolean;
  } | null>(null);

  /** Centro de cada punto en el lienzo. Mientras se mueve un ambiente con lo que tiene adentro, lo acompañan. */
  const centros = useMemo(() => {
    const corrido = fondo.corrimiento;
    return Object.fromEntries(
      puntos.map((p) => {
        const sigue = corrido && ambienteDe[p.id] === corrido.ambienteId;
        return [
          p.id,
          arrastre[p.id] ?? {
            x: (p.x + (sigue ? corrido.x : 0)) * ESCALA_PF,
            y: (p.y + (sigue ? corrido.y : 0)) * ESCALA_PF,
          },
        ];
      }),
    );
  }, [puntos, arrastre, fondo.corrimiento, ambienteDe]);

  /** Los ductos listos para dibujar: su curva, rótulos, marcas de bajada y cables. */
  const ductos = useMemo<DuctoDibujado[]>(() => {
    /** Traza de control de un ducto en el lienzo, con el quiebre que se está arrastrando. */
    const controlDe = (d: DuctoPF): Traza | undefined => {
      const [de, a] = [centros[d.de], centros[d.a]];
      if (!de || !a) return undefined;
      const vertices = (d.vertices ?? []).map((v) => ({
        x: v.x * ESCALA_PF,
        y: v.y * ESCALA_PF,
      }));
      if (doblando?.ductoId === d.id) {
        if (doblando.nuevo) vertices.splice(doblando.indice, 0, doblando.punto);
        else vertices[doblando.indice] = doblando.punto;
      }
      return [de, ...vertices, a];
    };
    const colorDeCable = (c: ConductorEnDucto): string => {
      switch (c.funcion) {
        case "fase":
          return tinta.linea;
        case "neutro":
          return tinta.neutro;
        case "retorno":
          return tinta.retorno;
        case "puente":
          return tinta.viajero;
        case "tierra":
          return tinta.pe;
        default:
          return c.cableId.endsWith(":neutro") ? tinta.neutro : tinta.linea;
      }
    };
    return tramos.flatMap((t) => {
      const d = pf.ductos[t.ductoId];
      const control = d && controlDe(d);
      if (!d || !control) return [];
      // Una bajada va curva, como en el plano a mano.
      const curva = t.bajadasM[0] > 0 || t.bajadasM[1] > 0;
      const muestras = muestrear(control, curva);
      const largo = largoDeTraza(muestras) || 1;
      const f = Math.min(0.45, (LADO_PUNTO / 2 + 7) / largo);
      const cab = cableado.porDucto[t.ductoId];
      // Un color por cada circuito que pasa, en el orden de los circuitos.
      const deLosCircuitos = [
        ...new Set(
          (cab?.conductores ?? []).flatMap((c) =>
            c.circuitoId && pf.circuitos[c.circuitoId] ? [c.circuitoId] : [],
          ),
        ),
      ]
        .sort((a, b) => pf.circuitos[a]!.orden - pf.circuitos[b]!.orden)
        .map((id) => colores[id] ?? COLOR_SIN_CIRCUITO);
      const metros =
        t.verticalM > 0
          ? `${formatear(t.horizontalM)} + ↓${formatear(t.verticalM)} m`
          : `${formatear(t.horizontalM)} m`;
      return [
        {
          ductoId: t.ductoId,
          recorrido: t.recorrido,
          color:
            colores[
              t.circuitos.find((id) => pf.circuitos[id]?.tipo === t.tipo) ??
                t.circuitos[0] ??
                ""
            ] ?? COLOR_SIN_CIRCUITO,
          colores: deLosCircuitos,
          conductores: cab?.rotulo ?? "",
          medida: `Ø${formatear(t.diametroMm)} · ${metros}`,
          saturado: cab?.ocupacion.saturado ?? false,
          muestras,
          clic: recortar(muestras, LADO_PUNTO / 2 + 2),
          marcas: [
            t.bajadasM[0] > 0 ? puntoALo(muestras, f).punto : null,
            t.bajadasM[1] > 0 ? puntoALo(muestras, 1 - f).punto : null,
          ].flatMap((m) => m ?? []),
          vertices: control.slice(1, -1),
          manijas: manijas(control, curva, zoom, HUECO_DE_MANIJA_PX),
          cables: (cab?.conductores ?? []).map((c) => ({
            cableId: c.cableId,
            color: colorDeCable(c),
            bicolor: c.funcion === "tierra",
          })),
          vivos: energia?.vivos.get(t.ductoId) ?? SIN_NADA,
        },
      ];
    });
  }, [tramos, centros, colores, pf, cableado, doblando, zoom, energia, tinta]);

  // --- Qué hay debajo de lo que se arrastra ----------------------------------------
  const ductoBajo = (p: Vertice, excluir?: Id): DuctoDibujado | undefined => {
    let mejor: { d: DuctoDibujado; distancia: number } | undefined;
    for (const d of ductos) {
      const ducto = pf.ductos[d.ductoId];
      if (excluir && (ducto?.de === excluir || ducto?.a === excluir)) continue;
      const distancia = distanciaATraza(d.muestras, p);
      if (
        distancia < CERCA_DE_UN_DUCTO_PX / zoom &&
        (!mejor || distancia < mejor.distancia)
      )
        mejor = { d, distancia };
    }
    return mejor?.d;
  };
  /** Un punto del mismo tipo justo debajo: un toma o un interruptor se juntan con otro igual. */
  const igualBajo = (
    p: Vertice,
    tipo: "toma" | "interruptor",
    excluir?: Id,
  ): Id | undefined =>
    puntos.find((q) => {
      const c = centros[q.id];
      return (
        q.tipo === tipo &&
        q.id !== excluir &&
        c &&
        Math.hypot(c.x - p.x, c.y - p.y) < LADO_PUNTO / 2 + 4
      );
    })?.id;
  /** Lo que recibe un punto de tipo `tipo` soltado en `p`. */
  const destinoEn = (p: Vertice, tipo: TipoPunto, excluir?: Id): Destino => {
    const igual =
      tipo === "toma" || tipo === "interruptor"
        ? igualBajo(p, tipo, excluir)
        : undefined;
    if (igual) return { clase: "punto", id: igual };
    const ducto = tipo === "tablero" ? undefined : ductoBajo(p, excluir);
    return ducto ? { clase: "ducto", id: ducto.ductoId } : null;
  };
  /** Sobre un ducto, el punto queda justo encima de su curva. */
  const sobreElDucto = (p: Vertice, ductoId: Id): Vertice => {
    const d = ductos.find((x) => x.ductoId === ductoId);
    return d ? puntoMasCercano(d.muestras, p).punto : p;
  };
  const enMetrosDe = (p: Vertice) => ({
    x: cm(p.x / ESCALA_PF),
    y: cm(p.y / ESCALA_PF),
  });

  const nodos = useMemo<PuntoRF[]>(
    () =>
      puntos.map((p) => {
        const circuitoId = circuitoDelPunto(p);
        const circuito = circuitoId ? pf.circuitos[circuitoId] : undefined;
        const codigo = circuito ? codigoPF(pf, circuito.id) : "";
        const ambiente = ambienteDe[p.id]
          ? pf.ambientes[ambienteDe[p.id]!]?.nombre
          : undefined;
        const elegido = elegidos.has(`punto:${p.id}`);
        return {
          id: p.id,
          type: "punto",
          position: centros[p.id]!,
          origin: [0.5, 0.5] as [number, number],
          width: LADO_PUNTO,
          height: LADO_PUNTO,
          measured: { width: LADO_PUNTO, height: LADO_PUNTO },
          selected: elegido,
          draggable: herramienta === "elegir",
          deletable: false,
          data: {
            tipo: p.tipo,
            palancas: p.tipo === "interruptor" ? palancasDe(pf, p) : [],
            modulos: p.tipo === "toma" ? p.modulos : 1,
            rotulo: p.nombre || codigo,
            titulo: [
              nombreDePunto(pf, p),
              circuito && `${codigo} · ${circuito.nombre}`,
              ambiente ?? "sin ambiente",
            ]
              .filter(Boolean)
              .join(" — "),
            color: circuito
              ? (colores[circuito.id] ?? COLOR_SIN_CIRCUITO)
              : COLOR_SIN_CIRCUITO,
            origenDeDucto: desde === p.id,
            uniendo: herramienta === "ducto",
            destino: destino?.clase === "punto" && destino.id === p.id,
            encendida: encendidas.has(p.id) || tomasConCorriente.has(p.id),
            ...(herramienta === "probar" &&
              p.tipo === "toma" && {
                prueba: {
                  estado: [tomasConCorriente.has(p.id)],
                  alternar: () => usePlanoFacilStore.getState().alternarToma(p.id),
                },
                enchufados: (p.artefactos ?? []).map((a) => ({
                  nombre: nombreDeAparato.get(a.catalogoId) ?? "Aparato",
                  cantidad: a.cantidad,
                })),
              }),
            ...(herramienta === "probar" &&
              p.tipo === "interruptor" && {
                prueba: {
                  estado: Array.from(
                    { length: p.efectos },
                    (_, n) => palancas[p.id]?.[n] ?? false,
                  ),
                  alternar: (n: number) =>
                    usePlanoFacilStore.getState().alternar(p.id, n, p.efectos),
                },
              }),
            artefactos:
              p.tipo === "toma"
                ? (p.artefactos ?? []).reduce((s, a) => s + a.cantidad, 0)
                : 0,
            ...(p.tipo === "toma" &&
              elegido &&
              unoSolo &&
              herramienta === "elegir" && {
                alSumar: () =>
                  usePlanoFacilStore.getState().abrirArtefactos(p.id),
              }),
          },
        };
      }),
    [
      puntos,
      pf,
      centros,
      elegidos,
      unoSolo,
      herramienta,
      colores,
      desde,
      ambienteDe,
      destino,
      encendidas,
      tomasConCorriente,
      nombreDeAparato,
      palancas,
    ],
  );
  // --- Estirar una silueta desde sus bordes, como un ambiente -----------------------
  /** La caja de la silueta que se está estirando, en metros: centro y lados como se ven (ya girada). */
  const [estirando, setEstirando] = useState<CajaDeSilueta | null>(null);
  const estirarSilueta = (
    id: Id,
    borde: Borde,
    fase: "mueve" | "fin",
    arrastradoPx: { x: number; y: number },
  ) => {
    const s = pf.siluetas?.[id];
    if (!s) return;
    const [w0, h0] = medidasDe(s);
    const porMetro = flujo.getZoom() * ESCALA_PF;
    const [dx, dy] = [arrastradoPx.x / porMetro, arrastradoPx.y / porMetro];
    // El borde que se mueve cae en la grilla de 5 cm; el de enfrente queda quieto.
    const paso = (v: number) => Math.round(v / 0.05) * 0.05;
    const min = LADO_MINIMO_SILUETA_M;
    let [izq, der, arr, aba] = [s.x - w0 / 2, s.x + w0 / 2, s.y - h0 / 2, s.y + h0 / 2];
    if (borde.includes("izq")) izq = Math.min(paso(izq + dx), der - min);
    if (borde.includes("der")) der = Math.max(paso(der + dx), izq + min);
    if (borde.includes("arriba")) arr = Math.min(paso(arr + dy), aba - min);
    if (borde.includes("abajo")) aba = Math.max(paso(aba + dy), arr + min);
    const caja = { id, cx: (izq + der) / 2, cy: (arr + aba) / 2, w: der - izq, h: aba - arr };
    if (fase === "mueve") return setEstirando(caja);
    // Al soltar llega el último corrimiento: se guarda la caja que da, si cambió algo.
    setEstirando(null);
    if (Math.abs(caja.w - w0) < 0.005 && Math.abs(caja.h - h0) < 0.005) return;
    const girada = s.rotacion === 90 || s.rotacion === 270;
    actualizarSiluetaPF(id, (x) => {
      x.x = cm(caja.cx);
      x.y = cm(caja.cy);
      x.anchoM = cm(girada ? caja.h : caja.w);
      x.largoM = cm(girada ? caja.w : caja.h);
    });
  };

  const siluetas = useMemo<SiluetaRF[]>(
    () =>
      Object.values(pf.siluetas ?? {}).map((s) => {
        const caja = estirando?.id === s.id ? estirando : undefined;
        const [ancho, largo] = caja ? [caja.w, caja.h] : medidasDe(s);
        const girada = s.rotacion === 90 || s.rotacion === 270;
        const [w, h] = [ancho * ESCALA_PF, largo * ESCALA_PF];
        const elegida = elegidos.has(`silueta:${s.id}`);
        return {
          id: s.id,
          type: "silueta",
          position: caja
            ? { x: caja.cx * ESCALA_PF, y: caja.cy * ESCALA_PF }
            : (arrastre[s.id] ?? {
                x: s.x * ESCALA_PF,
                y: s.y * ESCALA_PF,
              }),
          origin: [0.5, 0.5] as [number, number],
          width: w,
          height: h,
          measured: { width: w, height: h },
          selected: elegida,
          draggable: herramienta === "elegir" && !caja,
          deletable: false,
          data: {
            tipo: s.tipo,
            rotacion: s.rotacion,
            medidasM: girada ? [largo, ancho] : [ancho, largo],
            titulo: `${ETIQUETA_SILUETA[s.tipo]} — ${formatear(ancho)} × ${formatear(largo)} m. Se estira desde los bordes; R la gira; Ctrl+C y Ctrl+V la copian con el mismo giro.`,
            ...(elegida &&
              unoSolo &&
              herramienta === "elegir" && {
                alEstirar: (
                  borde: Borde,
                  fase: "mueve" | "fin",
                  px: { x: number; y: number },
                ) => estirarSilueta(s.id, borde, fase, px),
              }),
          },
        };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pf.siluetas, arrastre, elegidos, unoSolo, herramienta, estirando],
  );
  const todosLosNodos = useMemo<NodoDelLienzo[]>(
    () => [...fondo.nodos, ...siluetas, ...nodos],
    [fondo.nodos, siluetas, nodos],
  );

  const alCambiarNodos = (todos: NodeChange<NodoDelLienzo>[]) => {
    const cambios = fondo.alCambiar(todos);
    const enVuelo: typeof arrastre = {};
    const soltados: typeof arrastre = {};
    for (const c of cambios) {
      if (c.type === "position" && c.position)
        (c.dragging ? enVuelo : soltados)[c.id] = c.position;
    }
    const soltadosIds = Object.keys(soltados);
    if (Object.keys(enVuelo).length === 0 && soltadosIds.length === 0) return;
    setArrastre((previo) => {
      const siguiente = { ...previo, ...enVuelo };
      for (const id of soltadosIds) delete siguiente[id];
      return siguiente;
    });

    // Un solo punto en vuelo, sin nada más: se marca dónde caería.
    const volando = Object.keys(enVuelo).filter((id) => pf.puntos[id]);
    if (volando.length === 1 && Object.keys(enVuelo).length === 1) {
      const p = pf.puntos[volando[0]!]!;
      setDestino(destinoEn(enVuelo[p.id]!, p.tipo, p.id));
    } else if (soltadosIds.length > 0) setDestino(null);

    const puntosSoltados = soltadosIds.filter((id) => pf.puntos[id]);
    // Un punto solo, soltado sobre un toma o un ducto: se junta o se mete en el ducto.
    if (puntosSoltados.length === 1 && soltadosIds.length === 1) {
      const p = pf.puntos[puntosSoltados[0]!]!;
      const caida = destinoEn(soltados[p.id]!, p.tipo, p.id);
      if (caida?.clase === "punto") {
        const r =
          p.tipo === "interruptor"
            ? fusionarInterruptoresPF(p.id, caida.id)
            : fusionarTomasPF(p.id, caida.id);
        if (!r.ok) avisar(r.motivo);
        else seleccionar({ clase: "punto", id: caida.id });
        return;
      }
      if (caida?.clase === "ducto") {
        moverPuntoAlDuctoPF(
          p.id,
          enMetrosDe(sobreElDucto(soltados[p.id]!, caida.id)),
          caida.id,
        );
        return;
      }
    }
    // Un clic sin mover también avisa una posición: solo se guarda lo que cambió, todo en un paso.
    const cambiados = (
      ids: Id[],
      antes: (id: Id) => { x: number; y: number } | undefined,
    ) =>
      Object.fromEntries(
        ids.flatMap((id) => {
          const a = antes(id);
          const ahora = enMetrosDe(soltados[id]!);
          return !a || (cm(a.x) === ahora.x && cm(a.y) === ahora.y)
            ? []
            : [[id, ahora]];
        }),
      );
    const puntosMovidos = cambiados(puntosSoltados, (id) => pf.puntos[id]);
    const siluetasMovidas = cambiados(soltadosIds, (id) => pf.siluetas?.[id]);
    if (
      Object.keys(puntosMovidos).length + Object.keys(siluetasMovidas).length >
      0
    )
      moverElementosPF({ puntos: puntosMovidos, siluetas: siluetasMovidas });
  };

  const alTocarPunto = (id: Id, varios: boolean) => {
    const p = pf.puntos[id];
    if (herramienta === "probar" && p?.tipo === "interruptor") {
      if (p.efectos === 1) usePlanoFacilStore.getState().alternar(id, 0, 1);
      return;
    }
    if (herramienta === "probar" && p?.tipo === "toma") {
      usePlanoFacilStore.getState().alternarToma(id);
      return;
    }
    if (herramienta !== "ducto") return elegir({ clase: "punto", id }, varios);
    if (!desde) return salirDe(id);
    if (desde === id) return salirDe(null);
    const ducto = unirPuntosPF(desde, id);
    // El que se acaba de unir es el arranque del próximo tramo.
    salirDe(id);
    if (ducto) seleccionar({ clase: "ducto", id: ducto });
  };

  // --- Desde la paleta ------------------------------------------------------------
  const tipoArrastrado = (e: DragEvent): TipoPunto | undefined => {
    const prefijo = `${MIME_PF}-`;
    return [...e.dataTransfer.types]
      .find((t) => t.startsWith(prefijo))
      ?.slice(prefijo.length) as TipoPunto | undefined;
  };
  const alArrastrarEncima = (e: DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    const tipo = tipoArrastrado(e);
    const p = flujo.screenToFlowPosition({ x: e.clientX, y: e.clientY });
    const nuevo = tipo ? destinoEn(p, tipo) : null;
    if (nuevo?.id !== destino?.id) setDestino(nuevo);
  };

  const alSoltarDeLaPaleta = (e: DragEvent) => {
    setDestino(null);
    const punto = flujo.screenToFlowPosition({ x: e.clientX, y: e.clientY });
    const silueta = e.dataTransfer.getData(MIME_SILUETA) as TipoSilueta | "";
    if (silueta) {
      e.preventDefault();
      const id = agregarSiluetaPF(silueta, enMetrosDe(punto));
      if (id) seleccionar({ clase: "silueta", id });
      return;
    }
    const tipo = e.dataTransfer.getData(MIME_PF) as TipoPunto | "";
    if (!tipo) return;
    e.preventDefault();
    const variante =
      (e.dataTransfer.getData(MIME_VARIANTE) as VariantePF | "") || undefined;
    const caida = destinoEn(punto, tipo);
    // Un tomacorriente sobre otro: la caja pasa a tener uno más. Un interruptor sobre otro: una tecla común más.
    if (caida?.clase === "punto") {
      const otro = pf.puntos[caida.id];
      if (otro?.tipo === "toma" && otro.modulos >= MODULOS_MAX)
        return avisar(`Una caja lleva hasta ${MODULOS_MAX} tomacorrientes.`);
      if (otro?.tipo === "interruptor") {
        const suma = sumarTecla(
          contarTeclas(pf, otro),
          variante === "escalera",
        );
        if (!suma.ok) return avisar(suma.motivo);
        ponerTeclasPF(caida.id, suma.teclas);
        return seleccionar({ clase: "punto", id: caida.id });
      }
      actualizarPuntoPF(caida.id, (p) => {
        if (p.tipo === "toma") p.modulos += 1;
      });
      return seleccionar({ clase: "punto", id: caida.id });
    }
    const activo = usePlanoFacilStore.getState().circuitoId;
    const id =
      caida?.clase === "ducto" && tipo !== "tablero"
        ? agregarPuntoEnDuctoPF(
            norma,
            tipo,
            enMetrosDe(sobreElDucto(punto, caida.id)),
            circuitoPara(pf, norma, tipo, activo),
            caida.id,
            variante,
          )
        : agregarDesdePaleta(
            pf,
            norma,
            tipo,
            { x: punto.x / ESCALA_PF, y: punto.y / ESCALA_PF },
            activo,
            variante,
          );
    if (id) seleccionar({ clase: "punto", id });
  };

  // --- Doblar un ducto ------------------------------------------------------------
  const alEmpezarADoblar = (
    ductoId: Id,
    indice: number,
    nuevo: boolean,
    e: PointerEvent<SVGElement>,
  ) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDoblando({
      ductoId,
      indice,
      nuevo,
      punto: flujo.screenToFlowPosition({ x: e.clientX, y: e.clientY }),
      movio: false,
    });
  };
  const alDoblar = (e: PointerEvent<SVGElement>) => {
    if (!doblando) return;
    const p = flujo.screenToFlowPosition({ x: e.clientX, y: e.clientY });
    const enGrilla = {
      x: Math.round(p.x / GRILLA_PF) * GRILLA_PF,
      y: Math.round(p.y / GRILLA_PF) * GRILLA_PF,
    };
    setDoblando({ ...doblando, punto: enGrilla, movio: true });
  };
  const alTerminarDeDoblar = (e: PointerEvent<SVGElement>) => {
    if (!doblando) return;
    e.currentTarget.releasePointerCapture(e.pointerId);
    const { ductoId, indice, nuevo, punto, movio } = doblando;
    setDoblando(null);
    if (!movio) return;
    const enMetros = { x: punto.x / ESCALA_PF, y: punto.y / ESCALA_PF };
    if (nuevo) insertarVerticePF(ductoId, indice, enMetros);
    else moverVerticePF(ductoId, indice, enMetros);
  };

  // --- Dibujar un ambiente arrastrando sobre el fondo -----------------------------
  const [trazo, setTrazo] = useState<{
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  } | null>(null);
  /** Dónde empezó el trazo en curso. El estado es solo para dibujarlo: entre dos eventos puede no haberse actualizado. */
  const inicioDelTrazo = useRef<{ x: number; y: number } | null>(null);
  /** El clic que cierra el trazo también le llega al fondo: no tiene que soltar lo recién dibujado. */
  const recienDibujado = useRef(false);
  const enMetros = (e: PointerEvent) => {
    const p = flujo.screenToFlowPosition({ x: e.clientX, y: e.clientY });
    return { x: cm(ajustar(p.x / ESCALA_PF)), y: cm(ajustar(p.y / ESCALA_PF)) };
  };
  const rectDelTrazo = trazo && {
    x: Math.min(trazo.x0, trazo.x1),
    y: Math.min(trazo.y0, trazo.y1),
    anchoM: cm(Math.abs(trazo.x1 - trazo.x0)),
    largoM: cm(Math.abs(trazo.y1 - trazo.y0)),
  };

  const alBajar = (e: PointerEvent<HTMLDivElement>) => {
    if (
      herramienta !== "ambiente" ||
      e.button !== 0 ||
      !(e.target instanceof Element) ||
      !e.target.classList.contains("react-flow__pane")
    )
      return;
    const p = enMetros(e);
    inicioDelTrazo.current = p;
    setTrazo({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const alMover = (e: PointerEvent<HTMLDivElement>) => {
    const inicio = inicioDelTrazo.current;
    if (!inicio) return;
    const p = enMetros(e);
    setTrazo({ x0: inicio.x, y0: inicio.y, x1: p.x, y1: p.y });
  };
  const cortarTrazo = () => {
    inicioDelTrazo.current = null;
    setTrazo(null);
  };
  const alSubir = (e: PointerEvent<HTMLDivElement>) => {
    const inicio = inicioDelTrazo.current;
    if (!inicio) return;
    const fin = enMetros(e);
    cortarTrazo();
    recienDibujado.current = true;
    setTimeout(() => (recienDibujado.current = false), 0);
    const rect = {
      x: Math.min(inicio.x, fin.x),
      y: Math.min(inicio.y, fin.y),
      anchoM: cm(Math.abs(fin.x - inicio.x)),
      largoM: cm(Math.abs(fin.y - inicio.y)),
    };
    if (rect.anchoM < LADO_MINIMO_M || rect.largoM < LADO_MINIMO_M) return;
    const id = agregarAmbientePF(norma, rect);
    if (id) seleccionar({ clase: "ambiente", id });
  };

  /**
   * React Flow arrastra todo lo elegido junto. Si se agarra algo que no estaba
   * elegido (sin Ctrl), pasa a ser lo único elegido antes de que empiece el
   * arrastre, para no llevarse lo de antes.
   */
  const alBajarSobreUnNodo = (e: PointerEvent<HTMLDivElement>) => {
    if (herramienta !== "elegir" || e.button !== 0 || e.ctrlKey || e.metaKey)
      return;
    const nodo =
      e.target instanceof Element
        ? e.target.closest<HTMLElement>(".react-flow__node")
        : null;
    const id = nodo?.dataset.id;
    if (!id) return;
    const clase = pf.puntos[id] ? "punto" : pf.siluetas?.[id] ? "silueta" : null;
    if (clase && !elegidos.has(`${clase}:${id}`)) seleccionar({ clase, id });
  };

  const tomaDelMenu = menuArtefactos ? pf.puntos[menuArtefactos] : undefined;
  const centroDelMenu = tomaDelMenu && centros[tomaDelMenu.id];

  return (
    <div
      className={cx("relative h-full min-w-0 flex-1", lejos && "lienzo-lejos")}
      onPointerDownCapture={alBajarSobreUnNodo}
      onPointerDown={alBajar}
      onPointerMove={alMover}
      onPointerUp={alSubir}
      onPointerCancel={cortarTrazo}
    >
      <ContextoAmbientes
        value={{
          alRedimensionar: fondo.alRedimensionar,
          alElegir: elegirAmbiente,
        }}
      >
        <ReactFlow<NodoDelLienzo>
          nodes={todosLosNodos}
          nodeTypes={TIPOS_DE_NODO}
          onNodesChange={alCambiarNodos}
          onNodeClick={(e, nodo) => {
            const varios = e.ctrlKey || e.metaKey;
            if (nodo.type === "punto") alTocarPunto(nodo.id, varios);
            else if (nodo.type === "silueta" && herramienta === "elegir")
              elegir({ clase: "silueta", id: nodo.id }, varios);
          }}
          onDragOver={alArrastrarEncima}
          onDragLeave={() => setDestino(null)}
          onDrop={alSoltarDeLaPaleta}
          onNodeDragStart={fondo.leerTeclas}
          onNodeDrag={fondo.leerTeclas}
          onNodeDragStop={fondo.leerTeclas}
          onPaneClick={() => {
            if (recienDibujado.current) return;
            salirDe(null);
            seleccionar(null);
            usePlanoFacilStore.getState().abrirArtefactos(null);
          }}
          nodesConnectable={false}
          // Con la herramienta de ambientes, arrastrar sobre el fondo dibuja: el lienzo se corre con la rueda o el botón del medio.
          panOnDrag={herramienta === "ambiente" ? [1, 2] : true}
          // Al acomodar ambientes el ajuste lo hace el imán: la grilla de React Flow le ganaría de mano.
          snapToGrid={herramienta !== "ambiente"}
          snapGrid={[GRILLA_PF, GRILLA_PF]}
          deleteKeyCode={null}
          fitView
          fitViewOptions={{ maxZoom: 1, padding: 0.2 }}
          minZoom={0.1}
          maxZoom={3}
          proOptions={{ hideAttribution: false }}
          colorMode={tema === "claro" ? "light" : "dark"}
          className={
            herramienta === "ambiente" ? "cursor-crosshair" : undefined
          }
        >
          <Background
            id="metros"
            variant={BackgroundVariant.Lines}
            gap={ESCALA_PF}
            color="var(--color-grilla)"
          />
          <ViewportPortal>
            <DuctosPF
              ductos={ductos}
              vista={vista}
              elegidos={ductosElegidos}
              cableElegido={seleccion?.clase === "cable" ? seleccion.id : null}
              destino={destino?.clase === "ducto" ? destino.id : null}
              editable={herramienta === "elegir"}
              alElegir={(id, varios) => elegir({ clase: "ducto", id }, varios)}
              alElegirCable={(id) => seleccionar({ clase: "cable", id })}
              alEmpezarADoblar={alEmpezarADoblar}
              alDoblar={alDoblar}
              alTerminarDeDoblar={alTerminarDeDoblar}
              alQuitarQuiebre={quitarVerticePF}
            />
          </ViewportPortal>
          {tomaDelMenu && centroDelMenu && (
            <ViewportPortal>
              <div
                className="absolute"
                style={{
                  left: centroDelMenu.x + LADO_PUNTO / 2 + 10,
                  top: centroDelMenu.y - 20,
                  transform: `scale(${1 / zoom})`,
                  transformOrigin: "0 0",
                }}
              >
                <MenuArtefactos
                  tomaId={tomaDelMenu.id}
                  nombre={nombreDePunto(pf, tomaDelMenu)}
                />
              </div>
            </ViewportPortal>
          )}
          {rectDelTrazo && (
            <ViewportPortal>
              <div
                className="pointer-events-none absolute border-2 border-dashed border-acento bg-acento/10"
                style={{
                  left: rectDelTrazo.x * ESCALA_PF,
                  top: rectDelTrazo.y * ESCALA_PF,
                  width: rectDelTrazo.anchoM * ESCALA_PF,
                  height: rectDelTrazo.largoM * ESCALA_PF,
                }}
              >
                <span className="absolute left-1 top-1 rounded bg-panel/85 px-1 text-xs font-semibold tabular-nums text-tinta">
                  {formatear(rectDelTrazo.anchoM)} ×{" "}
                  {formatear(rectDelTrazo.largoM)} m
                </span>
              </div>
            </ViewportPortal>
          )}
          {fondo.guias && (
            <ViewportPortal>
              <GuiasDeIman
                guias={fondo.guias.filter((g) => g.iman !== "grilla")}
                escala={ESCALA_PF}
              />
            </ViewportPortal>
          )}
          <Controls showInteractive={false} />
        </ReactFlow>
      </ContextoAmbientes>

      <div className="pointer-events-none absolute bottom-3 left-14 z-10 max-w-80 rounded-xl border border-borde bg-panel/95 px-2.5 py-1.5 text-xs text-tinta-suave shadow-tarjeta">
        <div className="flex items-center gap-2">
          <BarraDeEscala escala={ESCALA_PF} />
          <button
            type="button"
            aria-expanded={ayudaAbierta}
            aria-controls="ayuda-del-lienzo"
            title={ayudaAbierta ? "Minimizar la ayuda" : "Mostrar la ayuda"}
            onClick={() => usePlanoFacilStore.getState().alternarAyuda()}
            className="pointer-events-auto ml-auto flex items-center gap-1 rounded-md px-1.5 py-0.5 text-tinta-suave transition-colors hover:bg-hundido hover:text-tinta"
          >
            {ayudaAbierta ? <ChevronDown size={14} /> : <CircleHelp size={14} />}
            {ayudaAbierta ? "Minimizar" : "Ayuda"}
          </button>
        </div>
        {ayudaAbierta && (
          <div id="ayuda-del-lienzo">
            <p className="mt-1.5 text-tinta">{AYUDA[herramienta]}</p>
            <p className="mt-1">
              {vista === "cables"
                ? "Cada línea es un conductor: fase, neutro, retorno, puente y tierra. Clic en uno para ver sus datos."
                : "Ducto entero: por el techo. A rayas: por la pared. La curva y el triángulo marcan una bajada. Soltá un punto sobre un ducto para meterlo en él; un toma sobre otro hace una caja doble. Con un ducto elegido, sus manijas lo doblan."}
            </p>
          </div>
        )}
      </div>

      {enVivo && (
        <ConsumoEnVivoPF
          pf={pf}
          vivo={enVivo}
          tensionV={calculo.proyecto.tensionV}
          fp={proyecto.opciones.fpPorDefecto}
        />
      )}
      {aviso && (
        <div
          role="alert"
          className="absolute left-1/2 top-3 z-10 w-[min(32rem,calc(100%-2rem))] -translate-x-1/2 rounded-xl border border-aviso/25 bg-aviso-suave px-3 py-2 text-aviso shadow-flotante"
        >
          {aviso}
        </div>
      )}
      {puntos.length === 0 && ambientes.length === 0 && (
        <p className="pointer-events-none absolute inset-x-0 top-1/3 px-6 text-center text-tinta-suave">
          El plano está vacío. Con la herramienta Ambientes dibujá los
          ambientes, y desde la lista de la izquierda sumá el tablero, las
          bocas, los tomacorrientes y los interruptores.
        </p>
      )}
    </div>
  );
}
