import { useEffect, useMemo, useState } from 'react'
import { AlertCircle, Building2, CheckCircle, Save } from 'lucide-react'

import { useDependenciaActiva } from '@/auth/hooks'
import { Can } from '@/auth/Can'
import { AnexoLayout } from '@/components/anexos/AnexoLayout'
import { UsuarioRegistro } from '@/components/anexos/UsuarioRegistro'
import { IndicadorFaltantes } from '@/components/anexos/IndicadorFaltantes'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { CargaBloque } from '@/components/ui/async-boundary'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { useEstadoEntrega } from '@/features/dashboard/use-dashboard'
import { useGuardarInformeGestion, useInformeGestion } from './use-gestion'
import { SeccionFilas } from './SeccionFilas'
import { PendientesDocumentalesTabla } from './PendientesDocumentalesTabla'
import type {
  EstadoInformeGestion,
  FilaBase,
  FilaDificultad,
  FilaFuncion,
  FilaLogro,
  FilaPendiente,
  NivelOrganizacional,
} from '@/types/gestion'

/** Una fila está vacía cuando ninguna de sus celdas (salvo el número) tiene texto. */
function esFilaVacia(fila: FilaBase): boolean {
  return Object.entries(fila).every(([campo, valor]) => campo === 'n' || !String(valor ?? '').trim())
}

/** Descarta las filas totalmente vacías antes de validar o enviar. */
function sinFilasVacias<T extends FilaBase>(filas: T[]): T[] {
  return filas.filter((fila) => !esFilaVacia(fila))
}

/** ¿Alguna fila con datos carece de su celda principal? */
function tieneFilasIncompletas<T extends FilaBase>(filas: T[], campoPrincipal: keyof T & string): boolean {
  return filas.some((fila) => !String(fila[campoPrincipal] ?? '').trim())
}

const NIVELES: { valor: NivelOrganizacional; etiqueta: string }[] = [
  { valor: 'primer_nivel', etiqueta: 'Primer nivel' },
  { valor: 'segundo_nivel', etiqueta: 'Segundo nivel' },
  { valor: 'tercer_nivel', etiqueta: 'Tercer nivel' },
  { valor: 'equipo_trabajo', etiqueta: 'Equipo de trabajo' },
]

export function InformeGestionPage() {
  const { dependenciaId } = useDependenciaActiva()
  const { data: estadoData, isLoading: cargandoEstado } = useEstadoEntrega(dependenciaId)
  const { data: informe, isLoading: cargandoInforme } = useInformeGestion(dependenciaId)
  const guardarMut = useGuardarInformeGestion()

  const estadoEntrega = estadoData?.entrega?.estado ?? null
  const esModificable =
    !estadoEntrega || estadoEntrega === 'borrador'

  // Estado de cabecera (Sección I) y de las cuatro tablas de filas.
  const [nivel, setNivel] = useState<NivelOrganizacional | null>(null)
  const [responsableNombre, setResponsableNombre] = useState('')
  const [cargoResponsable, setCargoResponsable] = useState('')
  const [cargoPeriodo, setCargoPeriodo] = useState('')
  const [funciones, setFunciones] = useState<FilaFuncion[]>([])
  const [logros, setLogros] = useState<FilaLogro[]>([])
  const [dificultades, setDificultades] = useState<FilaDificultad[]>([])
  const [pendientes, setPendientes] = useState<FilaPendiente[]>([])
  // Validación mostrada tras el último intento de guardado: el borrador solo
  // exige que las filas con datos tengan su celda principal; completar exige
  // además las secciones I y II.
  const [validarPara, setValidarPara] = useState<EstadoInformeGestion | null>(null)

  // Sincronizar los datos cargados con el estado del formulario.
  useEffect(() => {
    const responsable = informe?.responsable ?? informe?.cabecera?.responsable
    const cargo = informe?.cargo_responsable ?? informe?.cabecera?.cargo ?? ''
    setResponsableNombre(informe?.responsable_nombre ?? (responsable ? `${responsable.nombres} ${responsable.apellidos}`.trim() : ''))
    setCargoResponsable(cargo)
    setNivel(informe?.nivel_organizacional ?? informe?.cabecera?.nivel_organizacional ?? null)
    const guardado = informe?.cargo_periodo ?? ''
    setCargoPeriodo(informe?.periodo_gestion ?? (guardado === cargo ? '' : guardado.startsWith(`${cargo} · `) ? guardado.slice(cargo.length + 3) : guardado))
    setFunciones(informe?.funciones ?? [])
    setLogros(informe?.logros_items ?? [])
    setDificultades(informe?.dificultades_items ?? [])
    setPendientes(informe?.pendientes_items ?? [])
    setValidarPara(null)
  }, [informe])

  const funcionesConDatos = useMemo(() => sinFilasVacias(funciones), [funciones])
  const logrosConDatos = useMemo(() => sinFilasVacias(logros), [logros])
  const dificultadesConDatos = useMemo(() => sinFilasVacias(dificultades), [dificultades])
  const pendientesConDatos = useMemo(() => sinFilasVacias(pendientes), [pendientes])

  const erroresBorrador = useMemo(
    () => ({
      logros: tieneFilasIncompletas(logrosConDatos, 'actividad')
        ? 'Complete la actividad/intervención de cada logro o elimine la fila.'
        : undefined,
      dificultades: tieneFilasIncompletas(dificultadesConDatos, 'dificultad')
        ? 'Complete la dificultad y causa de cada fila o elimínela.'
        : undefined,
      pendientes: tieneFilasIncompletas(pendientesConDatos, 'asunto')
        ? 'Complete el asunto pendiente de cada fila o elimínela.'
        : undefined,
    }),
    [logrosConDatos, dificultadesConDatos, pendientesConDatos],
  )

  const erroresCompletar = useMemo(
    () => ({
      funciones: funcionesConDatos.length === 0 ? 'Registre al menos una función principal.' : undefined,
      logros: logrosConDatos.length === 0 ? 'Registre al menos un logro o resultado.' : undefined,
    }),
    [funcionesConDatos, logrosConDatos],
  )

  const errores = {
    funciones: validarPara === 'completado' ? erroresCompletar.funciones : undefined,
    logros: validarPara
      ? (validarPara === 'completado' ? erroresCompletar.logros : undefined) ?? erroresBorrador.logros
      : undefined,
    dificultades: validarPara ? erroresBorrador.dificultades : undefined,
    pendientes: validarPara ? erroresBorrador.pendientes : undefined,
  }

  // Requisitos pendientes para marcar el informe como completado (indicador «faltan: X»).
  const faltantes = useMemo(() => {
    const items: string[] = []
    if (erroresCompletar.funciones) items.push('una función principal')
    if (erroresCompletar.logros || erroresBorrador.logros) items.push('un logro con actividad')
    return items
  }, [erroresCompletar, erroresBorrador])

  const guardar = (estado: EstadoInformeGestion) => {
    if (!dependenciaId) return
    setValidarPara(estado)

    const bloqueaBorrador = Object.values(erroresBorrador).some(Boolean)
    const bloqueaCompletar = Object.values(erroresCompletar).some(Boolean)
    if (bloqueaBorrador || (estado === 'completado' && bloqueaCompletar)) return

    guardarMut.mutate({
      dependencia_id: dependenciaId,
      responsable_nombre: responsableNombre.trim() || null,
      cargo_responsable: cargoResponsable.trim() || null,
      nivel_organizacional: nivel,
      periodo_gestion: cargoPeriodo.trim() || null,
      funciones: funcionesConDatos,
      logros_items: logrosConDatos,
      dificultades_items: dificultadesConDatos,
      pendientes_items: pendientesConDatos,
      estado,
    })
  }

  const deshabilitado = !esModificable || guardarMut.isPending

  /** Botón «Guardar borrador» de cada sección: guarda todo el informe sin exigir I y II. */
  const guardarSeccion = (
    <Can permiso="anexos.registrar">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="gap-1.5"
        disabled={deshabilitado}
        onClick={() => guardar('borrador')}
      >
        <Save className="h-4 w-4" />
        Guardar borrador
      </Button>
    </Can>
  )

  const cargando = Boolean(dependenciaId) && (cargandoEstado || cargandoInforme)

  const acciones = (
    <>
      <Can permiso="anexos.registrar">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1.5"
          disabled={deshabilitado}
          onClick={() => guardar('borrador')}
        >
          <Save className="h-4 w-4" />
          Guardar Borrador
        </Button>
        <Button
          type="button"
          size="sm"
          className="gap-1.5 bg-secondary hover:bg-secondary-hover text-white"
          disabled={deshabilitado}
          onClick={() => guardar('completado')}
        >
          <CheckCircle className="h-4 w-4" />
          Marcar Completado
        </Button>
      </Can>
    </>
  )

  return (
    <AnexoLayout
      numeroAnexo="Anexo 02"
      tituloCorto="Informe de Gestión por Centro de Costo"
      titulo="Informe de Gestión por Centro de Costo"
      subtitulo="Funciones, logros, dificultades y agenda pendiente por secciones de filas (Directiva N.° 001-2026-MDSJ/A §7.2)"
      guiaSeleccion="Utilice el selector de dependencias en la barra superior para elegir el despacho o centro de costo y gestionar su Anexo 02."
      dependenciaId={dependenciaId}
      dependencia={estadoData?.dependencia}
      estadoEntrega={estadoEntrega}
      esModificable={esModificable}
      acciones={acciones}
      anexoObservable="gestion"
    >
      {cargando ? (
        <CargaBloque texto="Cargando Informe de Gestión (Anexo 02)…" />
      ) : (
        <>
          {/* Sección I — Identificación del centro de costo */}
          <Card className="relative z-10 overflow-visible border-primary/20 shadow-sm">
            <div className="rounded-t-xl border-b border-primary/15 bg-primary/5 px-5 py-4">
              <div className="flex flex-wrap items-center gap-2">
                <div>
                  <h2 className="flex items-center gap-2 font-semibold text-primary"><Building2 className="h-5 w-5" /> Identificación del responsable</h2>
                  <p className="mt-1 text-xs text-muted-foreground">Datos precargados. Puede corregirlos para este informe.</p>
                </div>
                <div className="ml-auto shrink-0">{guardarSeccion}</div>
              </div>
            </div>
            <CardContent className="space-y-4 p-4">
              {informe?.id && (
                <div className="print:hidden">
                  <p className="mb-1 text-xs text-muted-foreground">Último guardado por</p>
                  <UsuarioRegistro usuario={informe.elaborado_por} fecha={informe.updated_at} />
                </div>
              )}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="space-y-1">
                  <span className="text-xs text-muted-foreground">Centro de Costo / Despacho</span>
                  <div className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                    <Building2 className="h-4 w-4 shrink-0 text-primary" />
                    <span className="truncate">
                      {estadoData?.dependencia?.nombre ?? 'Despacho institucional'}
                    </span>
                  </div>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="responsable_nombre" className="text-xs">Responsable del despacho</Label>
                  <Input
                    id="responsable_nombre"
                    value={responsableNombre}
                    onChange={(e) => setResponsableNombre(e.target.value)}
                    disabled={deshabilitado}
                    maxLength={255}
                    placeholder="Nombres y apellidos"
                  />
                </div>
                <div className="space-y-1">
                  <span className="text-xs text-muted-foreground">Estado del Informe (Anexo 02)</span>
                  <div>
                    {informe?.estado === 'completado' ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-0.5 text-xs font-semibold text-success-fg">
                        <CheckCircle className="h-3 w-3" />
                        Completado
                      </span>
                    ) : informe?.estado === 'borrador' ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2.5 py-0.5 text-xs font-semibold text-warning-fg">
                        <Save className="h-3 w-3" />
                        En Borrador
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">
                        <AlertCircle className="h-3 w-3" />
                        Pendiente de Registro
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="cargo_responsable" className="text-xs">Cargo / puesto del responsable</Label>
                <Input
                  id="cargo_responsable"
                  value={cargoResponsable}
                  onChange={(e) => setCargoResponsable(e.target.value)}
                  disabled={deshabilitado}
                  maxLength={255}
                  placeholder="Cargo o puesto"
                />
              </div>
              <div className="grid grid-cols-1 gap-4 border-t pt-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="nivel_organizacional" className="text-xs">Nivel organizacional</Label>
                  <Select<NivelOrganizacional>
                    id="nivel_organizacional"
                    options={NIVELES.map((n) => ({ value: n.valor, label: n.etiqueta }))}
                    value={nivel}
                    onChange={setNivel}
                    disabled={deshabilitado}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cargo_periodo" className="text-xs">
                    Periodo de gestión
                  </Label>
                  <Input
                    id="cargo_periodo"
                    value={cargoPeriodo}
                    disabled={!esModificable}
                    placeholder="Ej. enero de 2025 a diciembre de 2026"
                    onChange={(e) => setCargoPeriodo(e.target.value)}
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Sección I — Funciones principales */}
          <SeccionFilas<FilaFuncion>
            numero={1}
            titulo="Principales funciones que desarrolla *"
            descripcion="Atribuciones y actividades sustantivas de la unidad orgánica según el ROF / MOF."
            hint="Transcriba cada función tal como aparece en el ROF o MOF. Una fila por función; use «Agregar función» para las demás."
            columnas={[
              {
                campo: 'descripcion',
                titulo: 'Función principal',
                placeholder: 'Ej. Formular y supervisar el Plan Operativo Institucional del área',
                multilinea: true,
                requerido: true,
              },
            ]}
            filas={funciones}
            filaVacia={() => ({ descripcion: '' })}
            onChange={setFunciones}
            disabled={deshabilitado}
            etiquetaAgregar="Agregar función"
            error={errores.funciones}
            acciones={guardarSeccion}
          />

          {/* Sección II — Logros y resultados */}
          <SeccionFilas<FilaLogro>
            numero={2}
            titulo="Logros y resultados obtenidos *"
            descripcion="Actividad o intervención, resultado logrado, indicador/meta y medio de verificación."
            hint="Para cada logro, enlace la actividad con su resultado medible y el documento que lo sustenta (acta, informe, oficio)."
            colorNumero="bg-emerald-600 text-white"
            columnas={[
              { campo: 'actividad', titulo: 'Actividad / intervención', placeholder: 'Ej. Digitalización del archivo 2023', multilinea: true, requerido: true, ancho: 1.2 },
              { campo: 'resultado', titulo: 'Resultado o logro', placeholder: 'Ej. 1 200 expedientes digitalizados', multilinea: true },
              { campo: 'indicador', titulo: 'Indicador / meta y cumplimiento', placeholder: 'Ej. 95 % de la meta anual', multilinea: true },
              { campo: 'verificacion', titulo: 'Medio de verificación', placeholder: 'Ej. Informe N.° 045-2026', multilinea: true },
            ]}
            filas={logros}
            filaVacia={() => ({ actividad: '', resultado: '', indicador: '', verificacion: '' })}
            onChange={setLogros}
            disabled={deshabilitado}
            etiquetaAgregar="Agregar logro"
            error={errores.logros}
            acciones={guardarSeccion}
          />

          {/* Sección III — Dificultades afrontadas */}
          <SeccionFilas<FilaDificultad>
            numero={3}
            titulo="Principales dificultades afrontadas"
            descripcion="Dificultad y su causa, efecto en la gestión y medida adoptada o recomendada (opcional)."
            hint="Opcional. Registre solo las dificultades relevantes para la continuidad de la gestión que recibe el sucesor."
            colorNumero="bg-amber-400 text-slate-950"
            columnas={[
              { campo: 'dificultad', titulo: 'Dificultad y causa', placeholder: 'Ej. Falta de personal CAS por recorte presupuestal', multilinea: true },
              { campo: 'efecto', titulo: 'Efecto / actividad afectada', multilinea: true },
              { campo: 'medida', titulo: 'Medida adoptada o recomendada', multilinea: true },
            ]}
            filas={dificultades}
            filaVacia={() => ({ dificultad: '', efecto: '', medida: '' })}
            onChange={setDificultades}
            disabled={deshabilitado}
            etiquetaAgregar="Agregar dificultad"
            error={errores.dificultades}
            acciones={guardarSeccion}
          />

          {/* Sección IV — Agenda pendiente */}
          <SeccionFilas<FilaPendiente>
            numero={4}
            titulo="Agenda pendiente y asuntos que requieren atención"
            descripcion="Asuntos en trámite, estado y acción requerida, documento de referencia, plazo y responsable (opcional). Los documentos pendientes del SGD se agregan solos."
            hint="Lo que el sucesor debe atender de inmediato: trámites abiertos, plazos por vencer y expedientes en curso."
            colorNumero="bg-blue-600 text-white"
            columnas={[
              { campo: 'asunto', titulo: 'Asunto pendiente / descripción', placeholder: 'Ej. Contrato de servicio de limpieza por renovar', multilinea: true, ancho: 1.3 },
              { campo: 'estado_accion', titulo: 'Estado y acción requerida', multilinea: true },
              { campo: 'documento_referencia', titulo: 'Doc. de referencia / expediente' },
              { campo: 'plazo', titulo: 'Plazo o fecha' },
              { campo: 'responsable', titulo: 'Unidad / responsable' },
            ]}
            filas={pendientes}
            filaVacia={() => ({
              asunto: '',
              estado_accion: '',
              documento_referencia: '',
              plazo: '',
              responsable: '',
            })}
            onChange={setPendientes}
            disabled={deshabilitado}
            etiquetaAgregar="Agregar asunto"
            error={errores.pendientes}
            acciones={guardarSeccion}
          />

          <PendientesDocumentalesTabla
            filas={informe?.agenda_documental ?? []}
            congeladosEn={informe?.pendientes_congelados_en ?? null}
          />

          {/* Barra de acciones inferior */}
          <Can permiso="anexos.registrar">
            <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-primary/20 bg-card p-4 shadow-lg">
              <IndicadorFaltantes
                faltantes={faltantes}
                textoCompleto="Listo para marcar completado."
              />
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={deshabilitado}
                  onClick={() => guardar('borrador')}
                >
                  <Save className="mr-1.5 h-4 w-4" />
                  Guardar como Borrador
                </Button>
                <Button
                  type="button"
                  className="bg-secondary hover:bg-secondary-hover text-white"
                  disabled={deshabilitado}
                  onClick={() => guardar('completado')}
                >
                  <CheckCircle className="mr-1.5 h-4 w-4" />
                  Completar Anexo 02
                </Button>
              </div>
            </div>
          </Can>
        </>
      )}
    </AnexoLayout>
  )
}
