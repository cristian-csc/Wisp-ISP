import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Input } from 'src/components/ui/input';
import {
  FormActions,
  FormCallout,
  FormDialog,
  FormField,
  FormGrid,
  FormSection,
} from 'src/components/shared/form';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from 'src/components/ui/select';
import { completarDatosInstalacion, type ClienteOut } from 'src/lib/clientes';
import { listCajasNap, type CajaNap } from 'src/lib/cajasnap';
import { listOnus, createOnu, updateOnu, type Onu } from 'src/lib/onus';

const NUEVO_EQUIPO = 'nuevo';
const SIN_MUFA = 'Sin mufa asignada';

/**
 * Registrar O CORREGIR la caja, el borne y el equipo de un cliente ya instalado.
 *
 * Es la mitad de oficina del cliente migrado: la hace quien tiene los papeles
 * del sistema viejo delante, sin que nadie salga a la calle. Sirve para dos
 * momentos: cuando la ficha entró vacía (completar), y cuando hay que corregir
 * algo que quedó mal o sin anotar (editar: la caja, el borne, el precinto, la
 * potencia, los metros, el equipo o su MAC).
 *
 * Cuando el cliente ya tiene datos, el formulario abre PRE-LLENADO con lo
 * actual, para poder cambiar una cosa sin borrar el resto. El backend además
 * deja intacto lo que no se envía, así que nada se pierde por descuido.
 */
export default function CompletarDatosDialog({
  cliente,
  open,
  onOpenChange,
  onListo,
  onuActual,
}: {
  cliente: ClienteOut;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onListo: () => void;
  /** La ONU que el cliente ya tiene asignada, para poder editarla (su MAC). */
  onuActual?: Onu | null;
}) {
  const [cajas, setCajas] = useState<CajaNap[]>([]);
  const [onus, setOnus] = useState<Onu[]>([]);
  const [cargando, setCargando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [cajaId, setCajaId] = useState('');
  const [borneNum, setBorneNum] = useState('');
  const [onuSel, setOnuSel] = useState('');
  const [serie, setSerie] = useState('');
  const [precinto, setPrecinto] = useState('');
  const [potencia, setPotencia] = useState('');
  const [metros, setMetros] = useState('');
  const [mac, setMac] = useState('');

  // ¿Ya tiene planta/equipo? Entonces se está EDITANDO, no completando desde
  // cero — cambia el texto de ayuda para que se entienda.
  const editando = !!cliente.borne || !!onuActual;

  useEffect(() => {
    if (!open) return;
    setError(null);
    // Pre-llenar con lo que el cliente ya tiene, para EDITAR sin borrar: los
    // campos vacíos no se tocan en el backend, pero mostrar lo actual evita
    // que, al cambiar un solo dato, el resto parezca en blanco.
    setCajaId(cliente.borne?.caja_nap?.id ? String(cliente.borne.caja_nap.id) : '');
    setBorneNum(cliente.borne?.numero != null ? String(cliente.borne.numero) : '');
    setPrecinto(cliente.borne?.codigo_precinto ?? '');
    setPotencia(
      cliente.borne?.potencia_optica_dbm != null ? String(cliente.borne.potencia_optica_dbm) : '',
    );
    setMetros(cliente.metros_cable != null ? String(cliente.metros_cable) : '');
    setOnuSel(onuActual ? String(onuActual.id) : '');
    setSerie(onuActual?.numero_serie ?? '');
    setMac(onuActual?.mac ?? '');

    setCargando(true);
    Promise.all([
      listCajasNap(cliente.zona?.id),
      // El almacén y lo que ya está repartido: el admin puede usar los dos.
      listOnus({ estado: 'en_almacen' }),
      listOnus({ estado: 'asignado_tecnico' }),
    ])
      .then(([cj, enAlmacen, asignadas]) => {
        setCajas(cj);
        setOnus([...enAlmacen, ...asignadas]);
      })
      .catch(() => setError('No se pudo cargar el inventario. Cierra y vuelve a intentarlo.'))
      .finally(() => setCargando(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, cliente.zona?.id]);

  // La ONU que ya tiene asignada está "instalada", no sale en el almacén ni en
  // lo repartido: se agrega a mano para poder seleccionarla y ver/editar su MAC.
  const onusConActual = useMemo(() => {
    if (!onuActual) return onus;
    if (onus.some((o) => o.id === onuActual.id)) return onus;
    return [onuActual, ...onus];
  }, [onus, onuActual]);

  // Agrupadas por mufa, como en la app: una zona puede tener varias.
  const porMufa = useMemo(() => {
    const grupos = new Map<string, CajaNap[]>();
    for (const c of cajas) {
      const clave = c.mufa_codigo ?? SIN_MUFA;
      const lista = grupos.get(clave);
      if (lista) lista.push(c);
      else grupos.set(clave, [c]);
    }
    return [...grupos.entries()].sort(([a], [b]) => {
      if (a === SIN_MUFA) return 1;
      if (b === SIN_MUFA) return -1;
      return a.localeCompare(b, 'es', { numeric: true });
    });
  }, [cajas]);

  const cajaElegida = cajas.find((c) => String(c.id) === cajaId) ?? null;
  const bornesElegibles = (cajaElegida?.bornes ?? []).filter(
    (b) => b.estado === 'libre' || b.cliente_id === cliente.id,
  );

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!!cajaId !== !!borneNum) {
      setError('La caja y el borne van juntos: el borne 3 existe en todas las cajas.');
      return;
    }
    if (onuSel === NUEVO_EQUIPO && !serie.trim() && !mac.trim()) {
      setError('Para dar de alta un equipo escribe su serie GPON o, si solo la tienes, su MAC.');
      return;
    }
    if (!cajaId && !onuSel && !metros) {
      setError('No hay nada que registrar todavía.');
      return;
    }

    setGuardando(true);
    try {
      let onuId: number | null = null;
      if (onuSel === NUEVO_EQUIPO) {
        const creada = await createOnu({
          numero_serie: serie.trim() || undefined,
          mac: mac.trim() || undefined,
        });
        onuId = creada.id;
      } else if (onuSel) {
        onuId = Number(onuSel);
        // Corregir la ONU existente si cambió su MAC o su serie (típico de un
        // migrado: entró solo con la MAC y ahora se completa la serie GPON).
        const sel = onusConActual.find((o) => String(o.id) === onuSel);
        const cambiosOnu: { mac?: string | null; numero_serie?: string } = {};
        const macNueva = mac.trim() || null;
        if (sel && macNueva !== (sel.mac ?? null)) cambiosOnu.mac = macNueva;
        const serieTrim = serie.trim();
        if (sel && serieTrim && serieTrim !== (sel.numero_serie ?? '')) {
          cambiosOnu.numero_serie = serieTrim;
        }
        if (Object.keys(cambiosOnu).length > 0) {
          await updateOnu(onuId, cambiosOnu);
        }
      }

      await completarDatosInstalacion(cliente.id, {
        caja_nap_id: cajaId ? Number(cajaId) : null,
        numero_borne: borneNum ? Number(borneNum) : null,
        onu_id: onuId,
        codigo_precinto: precinto.trim() || null,
        potencia_optica_dbm: potencia ? Number(potencia) : null,
        metros_cable: metros ? Number(metros) : null,
      });

      toast.success(editando ? 'Datos actualizados' : 'Datos registrados', {
        description: 'La ficha de este cliente ya está al día.',
      });
      onOpenChange(false);
      onListo();
    } catch (err: any) {
      setError(err?.response?.data?.detail ?? 'No se pudo guardar. Revisa los datos.');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={editando ? 'Editar datos de instalación' : 'Completar datos de instalación'}
      subtitle={cliente.nombre}
      icon="tabler:clipboard-check"
      tone="warning"
      size="lg"
      footer={
        <FormActions
          onCancel={() => onOpenChange(false)}
          submitLabel="Guardar"
          submitIcon="tabler:check"
          submitForm="completar-datos"
          submitting={guardando}
          disabled={cargando}
        />
      }
    >
      <form id="completar-datos" onSubmit={enviar}>
        <FormCallout>
          {editando
            ? 'Corrige o actualiza la caja, el borne, el precinto, la potencia, los metros, el equipo o su MAC. Cambia solo lo que haga falta: lo que dejes como está no se pierde.'
            : 'Este cliente ya está conectado, pero su ficha nunca tuvo caja, borne ni equipo. Registra lo que sepas con certeza y deja vacío lo demás: un dato puesto a ojo deja el mapa mintiendo y manda al próximo técnico a un viaje perdido.'}
        </FormCallout>

        <FormGrid>
          <FormSection title="Planta" icon="tabler:box">
            <FormField label="Caja NAP" icon="tabler:box" htmlFor="caja">
              <Select
                value={cajaId}
                onValueChange={(v) => {
                  setCajaId(v);
                  setBorneNum('');
                }}
              >
                <SelectTrigger id="caja">
                  <SelectValue placeholder={cargando ? 'Cargando…' : 'Sin registrar'} />
                </SelectTrigger>
                <SelectContent>
                  {porMufa.map(([mufa, lista]) => (
                    <SelectGroupMufa key={mufa} mufa={mufa} cajas={lista} />
                  ))}
                </SelectContent>
              </Select>
            </FormField>

            <FormField label="Borne" icon="tabler:plug" htmlFor="borne">
              <Select value={borneNum} onValueChange={setBorneNum} disabled={!cajaElegida}>
                <SelectTrigger id="borne">
                  <SelectValue
                    placeholder={cajaElegida ? 'Elegir borne' : 'Elige antes la caja'}
                  />
                </SelectTrigger>
                <SelectContent>
                  {bornesElegibles.map((b) => (
                    <SelectItem key={b.id} value={String(b.numero)}>
                      Borne {b.numero}
                      {b.cliente_id === cliente.id ? ' (el suyo)' : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>

            <FormField label="Código de precinto" icon="tabler:lock" htmlFor="precinto">
              <Input
                id="precinto"
                value={precinto}
                onChange={(e) => setPrecinto(e.target.value.toUpperCase())}
                placeholder="Opcional"
              />
            </FormField>
          </FormSection>

          <FormSection title="Equipo y medidas" icon="tabler:router">
            <FormField label="Equipo instalado" icon="tabler:router" htmlFor="onu" wide>
              <Select
                value={onuSel}
                onValueChange={(v) => {
                  setOnuSel(v);
                  if (v === NUEVO_EQUIPO) {
                    setMac('');
                    setSerie('');
                  } else {
                    const sel = onusConActual.find((o) => String(o.id) === v);
                    setMac(sel?.mac ?? '');
                    setSerie(sel?.numero_serie ?? '');
                  }
                }}
              >
                <SelectTrigger id="onu">
                  <SelectValue placeholder={cargando ? 'Cargando…' : 'Sin registrar'} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NUEVO_EQUIPO}>
                    + Dar de alta un equipo por su serie
                  </SelectItem>
                  {onusConActual.map((o) => (
                    <SelectItem key={o.id} value={String(o.id)}>
                      {o.numero_serie ?? (o.mac ? `MAC ${o.mac}` : '(sin serie)')}
                      {o.marca ? ` · ${o.marca}` : ''}
                      {onuActual && o.id === onuActual.id ? ' (el suyo)' : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>

            {onuSel && (
              <FormField
                label="Número de serie (GPON)"
                icon="tabler:barcode"
                htmlFor="serie"
                wide
                hint={
                  onuSel === NUEVO_EQUIPO
                    ? 'Si solo tienes la MAC (equipo migrado), déjala vacía y llena la MAC abajo. El técnico la completa después.'
                    : 'Si entró sin serie, puedes completarla aquí.'
                }
              >
                <Input
                  id="serie"
                  value={serie}
                  onChange={(e) => setSerie(e.target.value.toUpperCase())}
                  placeholder="Serie GPON de la etiqueta del equipo"
                />
              </FormField>
            )}

            {onuSel && (
              <FormField label="MAC del equipo" icon="tabler:cpu" htmlFor="comp-mac" wide>
                <Input
                  id="comp-mac"
                  value={mac}
                  onChange={(e) => setMac(e.target.value.toUpperCase())}
                  placeholder="Opcional — ej. A1:B2:C3:D4:E5:F6"
                />
              </FormField>
            )}

            <FormField label="Potencia óptica (dBm)" icon="tabler:wave-sine" htmlFor="potencia">
              <Input
                id="potencia"
                type="number"
                step="0.1"
                value={potencia}
                onChange={(e) => setPotencia(e.target.value)}
                placeholder="-18.5"
              />
            </FormField>

            <FormField label="Metros de cable" icon="tabler:ruler" htmlFor="metros">
              <Input
                id="metros"
                type="number"
                min={0}
                value={metros}
                onChange={(e) => setMetros(e.target.value)}
                placeholder="Opcional"
              />
            </FormField>
          </FormSection>
        </FormGrid>

        {error && (
          <FormCallout tone="error">
            <span className="font-medium">{error}</span>
          </FormCallout>
        )}
      </form>
    </FormDialog>
  );
}

/** Las cajas de una mufa, con su encabezado. Va aparte porque Select no
 *  acepta fragmentos con texto suelto entre los items. */
function SelectGroupMufa({ mufa, cajas }: { mufa: string; cajas: CajaNap[] }) {
  return (
    <>
      <div className="px-2 py-1.5 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
        {mufa}
      </div>
      {[...cajas]
        .sort((a, b) => a.codigo.localeCompare(b.codigo, 'es', { numeric: true }))
        .map((c) => {
          const libres = c.bornes.filter((b) => b.estado === 'libre').length;
          return (
            <SelectItem key={c.id} value={String(c.id)}>
              {c.codigo} — {libres} {libres === 1 ? 'borne libre' : 'bornes libres'}
            </SelectItem>
          );
        })}
    </>
  );
}
