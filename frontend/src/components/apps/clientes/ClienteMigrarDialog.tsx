import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { Input } from 'src/components/ui/input';
import {
  FormActions,
  FormCallout,
  FormDialog,
  FormField,
  FormGrid,
  FormSection,
  SegmentedChoice,
} from 'src/components/shared/form';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from 'src/components/ui/select';
import {
  createCliente,
  activarMigrado,
  ipsDisponibles,
  completarDatosInstalacion,
  listZonas,
  listPlanes,
  type Zona,
  type Plan,
} from 'src/lib/clientes';
import { listCajasNap, type CajaNap } from 'src/lib/cajasnap';
import { listOnus, createOnu, type Onu } from 'src/lib/onus';

const NUEVO_EQUIPO = 'nuevo';
const SIN_MUFA = 'Sin mufa asignada';

/**
 * Migrar un cliente del sistema anterior: entra ACTIVO de una vez, desde la
 * oficina, con toda su información en una sola ventana. No pasa por el técnico
 * y no se le envía ningún mensaje — ya estaba conectado y pagando.
 *
 * Solo para clientes AL DÍA: a los que vienen cortados por no pagar se los
 * migra recién cuando regularizan (si no, el panel diría "al día" y el router
 * diría "cortado"). El día de pago se hereda del sistema viejo; de ahí el
 * sistema calcula su próximo vencimiento y le manda los recordatorios en su
 * fecha. La planta (caja/borne/ONU) es opcional: se registra la que se tenga.
 */
export default function ClienteMigrarDialog({
  open,
  onOpenChange,
  onDone,
  tipoInicial,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onDone?: () => void;
  tipoInicial?: 'fibra_optica' | 'inalambrico';
}) {
  const navigate = useNavigate();
  const [zonas, setZonas] = useState<Zona[]>([]);
  const [planes, setPlanes] = useState<Plan[]>([]);
  const [cajas, setCajas] = useState<CajaNap[]>([]);
  const [onus, setOnus] = useState<Onu[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Datos del cliente
  const [tipoConexion, setTipoConexion] = useState<'fibra_optica' | 'inalambrico'>(
    tipoInicial ?? 'fibra_optica',
  );
  const [tipoDocumento, setTipoDocumento] = useState<'dni' | 'ruc'>('dni');
  const [nombre, setNombre] = useState('');
  const [dni, setDni] = useState('');
  const [ruc, setRuc] = useState('');
  const [responsable, setResponsable] = useState('');
  const [telefono, setTelefono] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [direccion, setDireccion] = useState('');
  const [zonaId, setZonaId] = useState('');
  const [planId, setPlanId] = useState('');
  const [cantidadTv, setCantidadTv] = useState('0');
  const [diaPago, setDiaPago] = useState('');

  // Planta (solo fibra, opcional)
  const [cajaId, setCajaId] = useState('');
  const [borneNum, setBorneNum] = useState('');
  const [onuSel, setOnuSel] = useState('');
  const [serieNueva, setSerieNueva] = useState('');
  const [mac, setMac] = useState('');
  const [precinto, setPrecinto] = useState('');
  const [potencia, setPotencia] = useState('');
  const [metros, setMetros] = useState('');

  const esEmpresa = tipoDocumento === 'ruc';
  const esFibra = tipoConexion === 'fibra_optica';

  function resetForm() {
    setTipoConexion(tipoInicial ?? 'fibra_optica');
    setTipoDocumento('dni');
    setNombre('');
    setDni('');
    setRuc('');
    setResponsable('');
    setTelefono('');
    setWhatsapp('');
    setDireccion('');
    setZonaId('');
    setPlanId('');
    setCantidadTv('0');
    setDiaPago('');
    setCajaId('');
    setBorneNum('');
    setOnuSel('');
    setSerieNueva('');
    setMac('');
    setPrecinto('');
    setPotencia('');
    setMetros('');
    setError(null);
  }

  useEffect(() => {
    if (!open) return;
    resetForm();
    listZonas().then(setZonas);
    listPlanes().then((all) => setPlanes(all.filter((p) => p.tipo_conexion !== 'satelital')));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Inventario para la planta: solo cuando es fibra. Las cajas se filtran por la
  // zona elegida; el equipo puede venir del almacén o de lo repartido.
  useEffect(() => {
    if (!open || !esFibra) {
      setCajas([]);
      setOnus([]);
      return;
    }
    const zid = zonaId ? Number(zonaId) : undefined;
    Promise.all([
      listCajasNap(zid),
      listOnus({ estado: 'en_almacen' }),
      listOnus({ estado: 'asignado_tecnico' }),
    ])
      .then(([cj, enAlmacen, asignadas]) => {
        setCajas(cj);
        setOnus([...enAlmacen, ...asignadas]);
      })
      .catch(() => {
        setCajas([]);
        setOnus([]);
      });
  }, [open, esFibra, zonaId]);

  // Un inalámbrico es doméstico y no tiene planta: al cambiar a inalámbrico se
  // vuelve a persona y se limpia lo de fibra.
  useEffect(() => {
    if (!esFibra) {
      setTipoDocumento('dni');
      setRuc('');
      setResponsable('');
      setCajaId('');
      setBorneNum('');
      setOnuSel('');
      setSerieNueva('');
      setMac('');
      setPrecinto('');
    }
  }, [esFibra]);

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
  const bornesLibres = (cajaElegida?.bornes ?? []).filter((b) => b.estado === 'libre');

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!nombre.trim()) return setError('El nombre es obligatorio.');
    if (!/^\d{8}$/.test(dni)) {
      return setError(
        esEmpresa ? 'El DNI del responsable debe tener 8 dígitos.' : 'El DNI debe tener 8 dígitos.',
      );
    }
    if (esEmpresa) {
      if (!/^(10|15|17|20)\d{9}$/.test(ruc)) {
        return setError('El RUC debe tener 11 dígitos y empezar en 10, 15, 17 o 20.');
      }
      if (!responsable.trim()) return setError('Indica el nombre del responsable de la empresa.');
    }
    if (!zonaId) return setError('Elige la zona del cliente.');
    if (!planId) return setError('Elige el plan del cliente.');
    const d = Number(diaPago);
    if (!Number.isInteger(d) || d < 1 || d > 31) {
      return setError('Indica el día de pago (un número del 1 al 31).');
    }
    if (!!cajaId !== !!borneNum) {
      return setError('La caja y el borne van juntos: el borne 3 existe en todas las cajas.');
    }
    if (onuSel === NUEVO_EQUIPO && !serieNueva.trim() && !mac.trim()) {
      return setError('Para dar de alta un equipo escribe su serie GPON o, si solo la tienes, su MAC.');
    }

    setLoading(true);
    try {
      // 1) Crear el cliente, marcado como migrado.
      const cliente = await createCliente({
        nombre: nombre.trim(),
        tipo_documento: tipoDocumento,
        dni,
        ruc: esEmpresa ? ruc : undefined,
        responsable_nombre: esEmpresa ? responsable.trim() : undefined,
        telefono: telefono || undefined,
        telefono_whatsapp: whatsapp || undefined,
        direccion: direccion || undefined,
        zona_id: Number(zonaId),
        plan_id: Number(planId),
        cantidad_tv: Number(cantidadTv) || 0,
        tipo_conexion: tipoConexion,
        migrado: true,
      });

      // 2) Dejarlo ACTIVO sin técnico ni mensajes. La IP es la que ya tiene en
      //    el router (si contesta); si no, se completa luego desde la ficha.
      let ip: string | null = null;
      try {
        ip = (await ipsDisponibles(cliente.id)).sugerida;
      } catch {
        ip = null;
      }
      await activarMigrado(cliente.id, { dia_de_pago: d, ip_estatica: ip });

      // 3) Planta (solo fibra, lo que se tenga). Si falta, no pasa nada: se
      //    completa después desde la ficha.
      if (esFibra && (cajaId || onuSel || metros || precinto || potencia)) {
        let onuId: number | null = null;
        if (onuSel === NUEVO_EQUIPO) {
          onuId = (
            await createOnu({
              numero_serie: serieNueva.trim() || undefined,
              mac: mac.trim() || undefined,
            })
          ).id;
        } else if (onuSel) {
          onuId = Number(onuSel);
        }
        await completarDatosInstalacion(cliente.id, {
          caja_nap_id: cajaId ? Number(cajaId) : null,
          numero_borne: borneNum ? Number(borneNum) : null,
          onu_id: onuId,
          codigo_precinto: precinto.trim() || null,
          potencia_optica_dbm: potencia ? Number(potencia) : null,
          metros_cable: metros ? Number(metros) : null,
        });
      }

      onOpenChange(false);
      onDone?.();
      toast.success(`${nombre.trim()} migrado y activo`, {
        description: 'No se le envió ningún mensaje. Ya entra al cobro y a los recordatorios.',
      });
      navigate(`/clientes/${cliente.id}`);
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : 'No se pudo migrar el cliente.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={(o) => {
        if (!o) resetForm();
        onOpenChange(o);
      }}
      title="Migrar cliente antiguo"
      subtitle="Cliente del sistema anterior — queda activo de una vez"
      icon="tabler:transfer-in"
      tone="brand"
      size="lg"
      footer={
        <FormActions
          onCancel={() => onOpenChange(false)}
          submitLabel="Migrar y activar"
          submitIcon="tabler:bolt"
          submitForm="migrar-cliente-form"
          submitting={loading}
        />
      }
    >
      <form id="migrar-cliente-form" onSubmit={enviar} className="flex flex-col gap-5">
        <FormCallout>
          <strong className="font-semibold">Solo para clientes al día.</strong> Entra activo de
          inmediato, sin pasar por el técnico y sin enviarle ningún mensaje — ya estaba conectado en
          el sistema anterior. Recibirá normalmente los recordatorios de pago y avisos de suspensión.
        </FormCallout>

        <div>
          <SegmentedChoice
            label="Tipo de conexión"
            valor={tipoConexion}
            onChange={setTipoConexion}
            opciones={[
              { valor: 'fibra_optica', etiqueta: 'Fibra óptica', icono: 'tabler:network' },
              { valor: 'inalambrico', etiqueta: 'Inalámbrico', icono: 'tabler:antenna' },
            ]}
          />
        </div>

        {esFibra && (
          <div>
            <SegmentedChoice
              label="Tipo de cliente"
              valor={tipoDocumento}
              onChange={setTipoDocumento}
              opciones={[
                { valor: 'dni', etiqueta: 'Persona', icono: 'tabler:user' },
                { valor: 'ruc', etiqueta: 'Empresa', icono: 'tabler:building' },
              ]}
            />
          </div>
        )}

        <FormGrid>
          <FormSection title="Datos del cliente" icon="tabler:user">
            <FormField label={esEmpresa ? 'Razón social' : 'Nombre completo'} htmlFor="mg-nombre" required wide>
              <Input id="mg-nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} />
            </FormField>

            {esEmpresa && (
              <FormField label="RUC" htmlFor="mg-ruc" required>
                <Input
                  id="mg-ruc"
                  value={ruc}
                  onChange={(e) => setRuc(e.target.value.replace(/\D/g, ''))}
                  placeholder="20xxxxxxxxx"
                  inputMode="numeric"
                />
              </FormField>
            )}

            <FormField
              label={esEmpresa ? 'DNI del responsable' : 'DNI'}
              htmlFor="mg-dni"
              required
              hint={esEmpresa ? 'De aquí salen las credenciales PPPoE, nunca del RUC.' : undefined}
            >
              <Input
                id="mg-dni"
                value={dni}
                onChange={(e) => setDni(e.target.value.replace(/\D/g, ''))}
                placeholder="8 dígitos"
                inputMode="numeric"
              />
            </FormField>

            {esEmpresa && (
              <FormField label="Nombre del responsable" htmlFor="mg-resp" required wide>
                <Input id="mg-resp" value={responsable} onChange={(e) => setResponsable(e.target.value)} />
              </FormField>
            )}

            <FormField label="Teléfono" htmlFor="mg-tel">
              <Input id="mg-tel" value={telefono} onChange={(e) => setTelefono(e.target.value)} />
            </FormField>

            <FormField label="WhatsApp" htmlFor="mg-wa" hint="Si lo dejas vacío, se usa el teléfono.">
              <Input id="mg-wa" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} />
            </FormField>

            <FormField label="Dirección" htmlFor="mg-dir" wide>
              <Input id="mg-dir" value={direccion} onChange={(e) => setDireccion(e.target.value)} />
            </FormField>
          </FormSection>

          <FormSection title="Servicio y cobro" icon="tabler:router">
            <FormField label="Zona" htmlFor="mg-zona" required>
              <Select value={zonaId} onValueChange={setZonaId}>
                <SelectTrigger id="mg-zona">
                  <SelectValue placeholder="Elige la zona" />
                </SelectTrigger>
                <SelectContent>
                  {zonas.map((z) => (
                    <SelectItem key={z.id} value={String(z.id)}>
                      {z.nombre}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>

            <FormField label="Plan" htmlFor="mg-plan" required>
              <Select value={planId} onValueChange={setPlanId}>
                <SelectTrigger id="mg-plan">
                  <SelectValue placeholder="Elige el plan" />
                </SelectTrigger>
                <SelectContent>
                  {planes
                    .filter((p) =>
                      esFibra ? p.tipo_conexion === 'fibra_optica' : p.tipo_conexion === 'inalambrico',
                    )
                    .map((p) => (
                      <SelectItem key={p.id} value={String(p.id)}>
                        {p.nombre} — S/ {p.precio}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </FormField>

            <FormField label="Cantidad de TV" htmlFor="mg-tv">
              <Input
                id="mg-tv"
                type="number"
                min={0}
                value={cantidadTv}
                onChange={(e) => setCantidadTv(e.target.value)}
              />
            </FormField>

            <FormField
              label="Día de pago"
              htmlFor="mg-dia"
              required
              hint="El día del mes en que paga (1 a 31). Si es 26 o más, el sistema lo cobra el 1."
            >
              <Input
                id="mg-dia"
                type="number"
                min={1}
                max={31}
                value={diaPago}
                onChange={(e) => setDiaPago(e.target.value)}
                placeholder="Ej: 10"
              />
            </FormField>
          </FormSection>
        </FormGrid>

        {esFibra && (
          <FormGrid>
            <FormSection title="Planta (opcional)" icon="tabler:box">
              <FormField label="Caja NAP" htmlFor="mg-caja">
                <Select
                  value={cajaId}
                  onValueChange={(v) => {
                    setCajaId(v);
                    setBorneNum('');
                  }}
                >
                  <SelectTrigger id="mg-caja">
                    <SelectValue placeholder={zonaId ? 'Sin registrar' : 'Elige antes la zona'} />
                  </SelectTrigger>
                  <SelectContent>
                    {porMufa.map(([mufa, lista]) => (
                      <SelectGroupMufa key={mufa} mufa={mufa} cajas={lista} />
                    ))}
                  </SelectContent>
                </Select>
              </FormField>

              <FormField label="Borne" htmlFor="mg-borne">
                <Select value={borneNum} onValueChange={setBorneNum} disabled={!cajaElegida}>
                  <SelectTrigger id="mg-borne">
                    <SelectValue placeholder={cajaElegida ? 'Elegir borne' : 'Elige antes la caja'} />
                  </SelectTrigger>
                  <SelectContent>
                    {bornesLibres.map((b) => (
                      <SelectItem key={b.id} value={String(b.numero)}>
                        Borne {b.numero}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>

              <FormField label="Código de precinto" htmlFor="mg-precinto">
                <Input
                  id="mg-precinto"
                  value={precinto}
                  onChange={(e) => setPrecinto(e.target.value.toUpperCase())}
                  placeholder="Opcional"
                />
              </FormField>
            </FormSection>

            <FormSection title="Equipo y medidas (opcional)" icon="tabler:device-desktop">
              <FormField label="Equipo instalado" htmlFor="mg-onu" wide>
                <Select value={onuSel} onValueChange={setOnuSel}>
                  <SelectTrigger id="mg-onu">
                    <SelectValue placeholder="Sin registrar" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NUEVO_EQUIPO}>+ Dar de alta un equipo por su serie</SelectItem>
                    {onus.map((o) => (
                      <SelectItem key={o.id} value={String(o.id)}>
                        {o.numero_serie ?? (o.mac ? `MAC ${o.mac}` : '(sin serie)')}
                        {o.marca ? ` · ${o.marca}` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>

              {onuSel === NUEVO_EQUIPO && (
                <>
                  <FormField
                    label="Número de serie (GPON)"
                    htmlFor="mg-serie"
                    wide
                    hint="Si solo tienes la MAC (del MikroTik), déjala vacía y llena la MAC. La serie se completa después."
                  >
                    <Input
                      id="mg-serie"
                      value={serieNueva}
                      onChange={(e) => setSerieNueva(e.target.value.toUpperCase())}
                      placeholder="Serie GPON de la etiqueta del equipo"
                    />
                  </FormField>
                  <FormField label="MAC del equipo" htmlFor="mg-mac" wide>
                    <Input
                      id="mg-mac"
                      value={mac}
                      onChange={(e) => setMac(e.target.value.toUpperCase())}
                      placeholder="Opcional — ej. A1:B2:C3:D4:E5:F6"
                    />
                  </FormField>
                </>
              )}

              <FormField label="Potencia óptica (dBm)" htmlFor="mg-pot">
                <Input
                  id="mg-pot"
                  type="number"
                  step="0.1"
                  value={potencia}
                  onChange={(e) => setPotencia(e.target.value)}
                  placeholder="-18.5"
                />
              </FormField>

              <FormField label="Metros de cable" htmlFor="mg-metros">
                <Input
                  id="mg-metros"
                  type="number"
                  min={0}
                  value={metros}
                  onChange={(e) => setMetros(e.target.value)}
                  placeholder="Opcional"
                />
              </FormField>
            </FormSection>
          </FormGrid>
        )}

        {error && (
          <FormCallout tone="error">
            <span className="font-medium">{error}</span>
          </FormCallout>
        )}
      </form>
    </FormDialog>
  );
}

/** Las cajas de una mufa, con su encabezado. Va aparte porque Select no acepta
 *  fragmentos con texto suelto entre los items. */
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
