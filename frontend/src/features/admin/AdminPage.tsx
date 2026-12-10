import { useMemo, useState } from 'react'
import {
  Building2,
  CheckCircle2,
  Clock,
  KeyRound,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserCog,
  UserPlus,
  Users,
  X,
} from 'lucide-react'

import { usePermiso } from '@/auth/hooks'
import { PERMISOS } from '@/auth/permisos'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { useConfirm } from '@/components/ui/confirm-dialog'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Pagination } from '@/components/ui/pagination'
import { Spinner } from '@/components/ui/spinner'
import { ActivarCuentaModal } from './ActivarCuentaModal'
import { EquivalenciasTab } from './EquivalenciasTab'
import { IngestasTab } from './IngestasTab'
import { UsuariosRolesTab } from './UsuariosRolesTab'
import { useActivarResponsables, useServidores } from './use-admin'
import type { ResultadoActivacionResponsables, ServidorPadronItem } from '@/types/admin'

export function AdminPage() {
  const puedeGestionarUsuarios = usePermiso(PERMISOS.GestionarUsuarios)
  const puedeGestionarRoles = usePermiso(PERMISOS.GestionarRoles)
  const puedeGestionarParametros = usePermiso(PERMISOS.GestionarParametros)
  const puedeEjecutarIngesta = usePermiso(PERMISOS.EjecutarIngestaSgd)

  const [pestana, setPestana] = useState<'padron' | 'usuarios' | 'centros' | 'ingestas'>('padron')

  // Sin ningún permiso de administración: acceso denegado.
  if (!puedeGestionarUsuarios && !puedeGestionarRoles && !puedeGestionarParametros && !puedeEjecutarIngesta) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Panel de Administración Institucional
          </h1>
          <p className="text-sm text-muted-foreground">
            Gestión de usuarios y activación de credenciales según Directiva N.° 001-2026-MDSJ/A §7.1
          </p>
        </div>

        <Card className="border-destructive/40 bg-destructive/5 p-8 text-center shadow-sm">
          <ShieldAlert className="mx-auto h-12 w-12 text-destructive" />
          <h2 className="mt-4 text-base font-semibold text-destructive">
            Acceso Exclusivo de Administración
          </h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
            El módulo de alta de usuarios, padrón de servidores y asignación de credenciales requiere el permiso{' '}
            <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-foreground font-semibold">
              usuarios.gestionar
            </code>
            {' '}o{' '}
            <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-foreground font-semibold">
              roles.gestionar
            </code>
            , reservados para la Administración del Sistema.
          </p>
        </Card>
      </div>
    )
  }

  // La pestaña inicial se adapta a los permisos del usuario.
  const disponibles = [
    puedeGestionarUsuarios && 'padron',
    puedeGestionarRoles && 'usuarios',
    puedeGestionarParametros && 'centros',
    puedeEjecutarIngesta && 'ingestas',
  ].filter(Boolean) as ('padron' | 'usuarios' | 'centros' | 'ingestas')[]
  const pestanaActiva = disponibles.includes(pestana) ? pestana : disponibles[0]

  return (
    <div className="space-y-6">
      {/* Cabecera Principal */}
      <div className="border-b pb-4">
        <div className="flex items-center gap-2">
          <span className="rounded bg-primary/10 px-2 py-0.5 font-mono text-xs font-semibold text-primary">
            Módulo §7.1
          </span>
          <span className="text-xs font-medium text-muted-foreground">
            Directiva N.° 001-2026-MDSJ/A
          </span>
        </div>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-foreground">
          Administración de Usuarios y Roles
        </h1>
        <p className="text-sm text-muted-foreground">
          Activación de cuentas del padrón, alta de usuarios externos (ETTE / personal externo) y asignación de roles institucionales.
        </p>
      </div>

      {/* Pestañas */}
      <div className="flex max-w-full items-center gap-1 overflow-x-auto border-b overscroll-x-contain">
        {puedeGestionarUsuarios && (
          <TabButton
            activo={pestanaActiva === 'padron'}
            onClick={() => setPestana('padron')}
          >
            Padrón de servidores
          </TabButton>
        )}
        {puedeGestionarRoles && (
          <TabButton
            activo={pestanaActiva === 'usuarios'}
            onClick={() => setPestana('usuarios')}
          >
            Usuarios externos y roles
          </TabButton>
        )}
        {puedeGestionarParametros && (
          <TabButton
            activo={pestanaActiva === 'centros'}
            onClick={() => setPestana('centros')}
          >
            Centros de costo (Anexo 01)
          </TabButton>
        )}
        {puedeEjecutarIngesta && (
          <TabButton activo={pestanaActiva === 'ingestas'} onClick={() => setPestana('ingestas')}>
            Ingestas SGD / SIGA
          </TabButton>
        )}
      </div>

      {pestanaActiva === 'padron' && <PadronTab />}
      {pestanaActiva === 'usuarios' && <UsuariosRolesTab />}
      {pestanaActiva === 'centros' && <EquivalenciasTab />}
      {pestanaActiva === 'ingestas' && <IngestasTab />}
    </div>
  )
}

function TabButton({
  activo,
  onClick,
  children,
}: {
  activo: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`-mb-px shrink-0 whitespace-nowrap border-b-2 px-3 py-2 text-xs font-medium transition-colors sm:px-4 sm:text-sm ${
        activo
          ? 'border-primary text-foreground'
          : 'border-transparent text-muted-foreground hover:text-foreground'
      }`}
    >
      {children}
    </button>
  )
}

function PadronTab() {
  const [buscar, setBuscar] = useState('')
  const [pagina, setPagina] = useState(1)
  const [filtroEstado, setFiltroEstado] = useState<'todos' | 'con_cuenta' | 'sin_cuenta'>('todos')
  const [servidorParaActivar, setServidorParaActivar] = useState<ServidorPadronItem | null>(null)
  const [resultadoMasivo, setResultadoMasivo] = useState<ResultadoActivacionResponsables | null>(null)
  const confirmar = useConfirm()
  const activarResponsables = useActivarResponsables()

  const handleActivarResponsables = async () => {
    const ok = await confirmar({
      title: 'Activar cuentas de responsables',
      description:
        'Se creará la cuenta de cada responsable de centro de costo que aún no la tenga, con su DNI como contraseña inicial. Al ingresar se les invitará a cambiarla. Las cuentas existentes no se modifican.',
      confirmText: 'Activar cuentas',
    })
    if (!ok) return
    activarResponsables.mutate(undefined, { onSuccess: setResultadoMasivo })
  }

  const { data: servidoresData, isLoading, error } = useServidores({
    buscar,
    page: pagina,
  })

  // Manejo de búsqueda y paginación
  const handleBuscar = (e: React.ChangeEvent<HTMLInputElement>) => {
    setBuscar(e.target.value)
    setPagina(1)
  }

  const handleLimpiarBuscador = () => {
    setBuscar('')
    setPagina(1)
  }

  // Filtrado local según estado de cuenta
  const itemsServidores = servidoresData?.data
  const servidoresFiltrados = useMemo(() => {
    const list = itemsServidores ?? []
    if (filtroEstado === 'todos') return list
    if (filtroEstado === 'con_cuenta') return list.filter((s) => s.cuenta !== null)
    return list.filter((s) => s.cuenta === null)
  }, [itemsServidores, filtroEstado])

  // KPIs de la página o universo
  const totalEnPadron = servidoresData?.meta?.total ?? 0
  const cuentasActivas = (itemsServidores ?? []).filter((s) => s.cuenta !== null).length
  const cuentasPendientes = (itemsServidores ?? []).filter((s) => s.cuenta === null).length
  const totalResponsables = (itemsServidores ?? []).filter((s) => s.es_responsable).length

  return (
    <div className="space-y-6">
      {/* Tarjetas KPI */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Total Servidores en Padrón
            </CardTitle>
            <Users className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-foreground">{totalEnPadron}</div>
            <p className="text-nota text-muted-foreground">Servidores registrados en el SGD/SIGA</p>
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-success-fg">
              Cuentas Habilitadas
            </CardTitle>
            <CheckCircle2 className="h-4 w-4 text-success-fg" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-success-fg">
              {cuentasActivas}
            </div>
            <p className="text-nota text-muted-foreground">Con credenciales operativas</p>
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-warning-fg">
              Cuentas Pendientes
            </CardTitle>
            <Clock className="h-4 w-4 text-warning-fg" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-warning-fg">
              {cuentasPendientes}
            </div>
            <p className="text-nota text-muted-foreground">Por activar en esta página</p>
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-info-fg">
              Responsables de Despacho
            </CardTitle>
            <UserCog className="h-4 w-4 text-info-fg" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-info-fg">
              {totalResponsables}
            </div>
            <p className="text-nota text-muted-foreground">Encargados de centros de costo</p>
          </CardContent>
        </Card>
      </div>

      {/* Activación masiva de responsables de centro de costo */}
      <Card className="shadow-sm">
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground">Cuentas de responsables de centro de costo</p>
            <p className="text-xs text-muted-foreground">
              Activa a todos los responsables sin cuenta. Contraseña inicial: su DNI (se les invita a cambiarla al ingresar).
            </p>
          </div>
          <Button
            size="sm"
            className="shrink-0 gap-1.5 text-xs"
            onClick={() => void handleActivarResponsables()}
            loading={activarResponsables.isPending}
          >
            <UserPlus className="h-3.5 w-3.5" />
            Activar responsables
          </Button>
        </CardContent>
      </Card>

      {/* Barra de Búsqueda y Filtros */}
      <Card className="shadow-sm">
        <CardContent className="p-4 space-y-3">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            {/* Buscador */}
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                type="text"
                placeholder="Buscar por DNI, nombres, apellidos o cargo..."
                value={buscar}
                onChange={handleBuscar}
                className="pl-9 pr-8 text-xs"
              />
              {buscar && (
                <button
                  type="button"
                  onClick={handleLimpiarBuscador}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Toggle de Estado */}
            <div className="grid w-full grid-cols-3 gap-1 rounded-lg border bg-muted/40 p-1 text-xs sm:flex sm:w-auto sm:items-center">
              <button
                type="button"
                onClick={() => setFiltroEstado('todos')}
                className={`min-w-0 rounded-md px-1.5 py-1 font-medium transition-colors sm:px-3 ${
                  filtroEstado === 'todos'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Todos ({(itemsServidores ?? []).length})
              </button>
              <button
                type="button"
                onClick={() => setFiltroEstado('sin_cuenta')}
                className={`min-w-0 rounded-md px-1.5 py-1 font-medium transition-colors sm:px-3 ${
                  filtroEstado === 'sin_cuenta'
                    ? 'bg-background text-warning-fg shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Sin Cuenta ({cuentasPendientes})
              </button>
              <button
                type="button"
                onClick={() => setFiltroEstado('con_cuenta')}
                className={`min-w-0 rounded-md px-1.5 py-1 font-medium transition-colors sm:px-3 ${
                  filtroEstado === 'con_cuenta'
                    ? 'bg-background text-success-fg shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Con Cuenta ({cuentasActivas})
              </button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Tabla de Servidores */}
      <Card className="shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="flex min-h-[300px] items-center justify-center">
            <Spinner className="h-8 w-8 text-primary" />
          </div>
        ) : error ? (
          <div className="p-8 text-center text-xs text-destructive">
            Error al consultar el padrón de servidores.
          </div>
        ) : servidoresFiltrados.length === 0 ? (
          <div className="p-12 text-center text-xs text-muted-foreground">
            No se encontraron servidores con los criterios de búsqueda indicados.
          </div>
        ) : (
          <div className="max-w-full overflow-x-auto overscroll-x-contain">
            <table className="w-full min-w-[44rem] text-left text-xs border-collapse">
              <thead>
                <tr className="border-b bg-muted/30 text-muted-foreground font-semibold">
                  <th className="py-3 px-4">Servidor Público</th>
                  <th className="py-3 px-4">DNI</th>
                  <th className="py-3 px-4">Cargo Institucional</th>
                  <th className="py-3 px-4">Centro de Costo Asignado</th>
                  <th className="py-3 px-4 text-center">Estado de Cuenta</th>
                  <th className="py-3 px-4 text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {servidoresFiltrados.map((servidor) => {
                  const tieneCuenta = servidor.cuenta !== null

                  return (
                    <tr
                      key={servidor.id}
                      className="hover:bg-muted/20 transition-colors"
                    >
                      {/* Servidor */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary font-semibold text-xs">
                            {servidor.nombres.charAt(0)}
                            {servidor.apellidos.charAt(0)}
                          </div>
                          <div>
                            <span className="font-semibold text-foreground block">
                              {servidor.nombres} {servidor.apellidos}
                            </span>
                            {servidor.es_responsable && (
                              <span className="inline-flex items-center gap-1 text-mini font-semibold text-info-fg">
                                <ShieldCheck className="h-3 w-3" />
                                Responsable de Despacho
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* DNI */}
                      <td className="py-3 px-4 font-mono font-medium text-foreground">
                        {servidor.dni}
                      </td>

                      {/* Cargo */}
                      <td className="py-3 px-4 text-muted-foreground max-w-[200px] truncate">
                        {servidor.cargo || 'Servidor Municipal'}
                      </td>

                      {/* Dependencia */}
                      <td className="py-3 px-4 text-muted-foreground max-w-[240px]">
                        {servidor.dependencia ? (
                          <div className="flex items-start gap-1">
                            <Building2 className="h-3.5 w-3.5 flex-shrink-0 text-muted-foreground mt-0.5" />
                            <span className="truncate" title={servidor.dependencia.nombre}>
                              <span className="font-mono text-nota font-semibold text-foreground">
                                {servidor.dependencia.codigo}
                              </span>{' '}
                              · {servidor.dependencia.nombre}
                            </span>
                          </div>
                        ) : (
                          <span className="italic text-muted-foreground/70">Sin dependencia</span>
                        )}
                      </td>

                      {/* Estado Cuenta */}
                      <td className="py-3 px-4 text-center">
                        {tieneCuenta ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-0.5 text-nota font-semibold text-success-fg">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Activa
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2.5 py-0.5 text-nota font-semibold text-warning-fg">
                            <Clock className="h-3.5 w-3.5" />
                            Sin Cuenta
                          </span>
                        )}
                      </td>

                      {/* Acciones */}
                      <td className="py-3 px-4 text-right">
                        {tieneCuenta ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setServidorParaActivar(servidor)}
                            className="h-8 gap-1.5 text-xs text-muted-foreground hover:text-foreground"
                          >
                            <UserCheck className="h-3.5 w-3.5" />
                            Ver Asignación
                          </Button>
                        ) : (
                          <Button
                            variant="default"
                            size="sm"
                            onClick={() => setServidorParaActivar(servidor)}
                            className="h-8 gap-1.5 text-xs shadow-sm"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                            Activar Cuenta
                          </Button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Paginación */}
        {servidoresData?.meta && (
          <Pagination
            currentPage={servidoresData.meta.current_page}
            lastPage={servidoresData.meta.last_page}
            total={servidoresData.meta.total}
            from={servidoresData.meta.from}
            to={servidoresData.meta.to}
            onPageChange={(p) => setPagina(p)}
          />
        )}
      </Card>

      {/* Resultado de la activación masiva */}
      <Dialog
        open={resultadoMasivo !== null}
        onClose={() => setResultadoMasivo(null)}
        title="Resultado de la activación"
        description={
          resultadoMasivo
            ? `${resultadoMasivo.activadas.length} cuenta(s) activada(s), ${resultadoMasivo.omitidas.length} omitida(s).`
            : undefined
        }
      >
        {resultadoMasivo && (
          <div className="space-y-4 text-xs">
            {resultadoMasivo.activadas.length === 0 && resultadoMasivo.omitidas.length === 0 && (
              <p className="text-muted-foreground">Todos los responsables de centro de costo ya tenían cuenta.</p>
            )}
            {resultadoMasivo.omitidas.length > 0 && (
              <div className="space-y-1.5">
                <p className="font-semibold text-warning-fg">No se pudieron activar</p>
                <ul className="divide-y rounded-md border">
                  {resultadoMasivo.omitidas.map((fila) => (
                    <li key={fila.servidor_id} className="px-3 py-2">
                      <span className="font-medium text-foreground">{fila.nombre}</span>{' '}
                      <span className="font-mono text-muted-foreground">DNI {fila.dni}</span>
                      <span className="block text-muted-foreground">{fila.motivo}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {resultadoMasivo.activadas.length > 0 && (
              <div className="space-y-1.5">
                <p className="font-semibold text-success-fg">Activadas</p>
                <ul className="max-h-60 divide-y overflow-y-auto rounded-md border">
                  {resultadoMasivo.activadas.map((fila) => (
                    <li key={fila.servidor_id} className="px-3 py-2">
                      <span className="font-medium text-foreground">{fila.nombre}</span>{' '}
                      <span className="font-mono text-muted-foreground">DNI {fila.dni}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="flex justify-end">
              <Button size="sm" onClick={() => setResultadoMasivo(null)}>
                Entendido
              </Button>
            </div>
          </div>
        )}
      </Dialog>

      {/* Modal de Activación */}
      <ActivarCuentaModal
        open={servidorParaActivar !== null}
        onClose={() => setServidorParaActivar(null)}
        servidor={servidorParaActivar}
      />
    </div>
  )
}
