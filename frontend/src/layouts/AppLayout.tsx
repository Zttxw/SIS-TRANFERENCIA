import { ArrowLeftRight, ChevronDown, ChevronRight, FolderTree, KeyRound, LogOut, Menu, Wrench, X } from 'lucide-react'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { NavLink, Outlet, useLocation, useNavigation } from 'react-router-dom'
import { toast } from 'sonner'

import { useAuth } from '@/auth/hooks'
import { Button } from '@/components/ui/button'
import { useConfirm } from '@/components/ui/confirm-dialog'
import { CambiarPasswordDialog } from '@/features/auth/CambiarPasswordDialog'
import { PerfilAccesoDialog } from '@/features/auth/PerfilAccesoDialog'
import { DependenciaSelector } from '@/features/organization/DependenciaSelector'
import { api } from '@/lib/api'
import { cambioPasswordPospuesto, posponerCambioPassword } from '@/lib/token'
import { cn } from '@/lib/utils'

import { ITEMS_NAV } from './navegacion'

function getInfoEstructura(esSubmenu = false) {
  return {
    etiqueta: esSubmenu ? 'Anexo 01 · Centros de costo' : 'Estructura Orgánica',
    icono: FolderTree,
  }
}

function getRolEtiqueta(usuario: {
  servidor?: { cargo?: string | null } | null
  roles?: Array<{ rol: string }>
  es_global?: boolean
  perfil_activo?: string | null
} | null): string {
  if (!usuario) return ''
  // Como ETTE no actúa con su cargo de la entidad.
  if (usuario.servidor?.cargo && usuario.perfil_activo !== 'ette') return usuario.servidor.cargo
  const rolCodes = new Set(usuario.roles?.map((r) => r.rol) ?? [])
  if (rolCodes.has('administrador')) return 'Administrador'
  if (rolCodes.has('ette')) return 'Titular ETTE'
  if (rolCodes.has('etts')) return 'Equipo ETTS'
  if (rolCodes.has('responsable_centro_costo')) return 'Responsable Centro de Costo'
  if (rolCodes.has('delegado_ette')) return 'Coordinador ETTE'
  return usuario.es_global ? 'Administrador' : 'Servidor Público'
}

/**
 * Layout base autenticado: barra lateral de navegación (sidebar) con identidad
 * institucional (token --sidebar), submenú colapsable para anexos y topbar con selector de dependencia + usuario + logout.
 */
export function AppLayout() {
  const { usuario, permisos, cerrarSesion, perfilPorElegir } = useAuth()
  const confirmar = useConfirm()
  const queryClient = useQueryClient()
  const location = useLocation()
  const navigation = useNavigation()
  const [menuAbierto, setMenuAbierto] = useState(false)
  const [cambioPasswordAbierto, setCambioPasswordAbierto] = useState(false)
  const [cambioPerfilAbierto, setCambioPerfilAbierto] = useState(false)
  const conDosPerfiles = (usuario?.perfiles?.length ?? 0) > 1
  const perfilActual = usuario?.perfiles?.find((p) => p.perfil === usuario.perfil_activo)
  const [pospuesto, setPospuesto] = useState(cambioPasswordPospuesto)
  // Primera sesión con la contraseña inicial (DNI): se ofrece cambiarla al
  // ingresar; «Más tarde» la pospone hasta el próximo inicio de sesión.
  const ofrecerCambioInicial = usuario?.debe_cambiar_password === true && !pospuesto

  // Rutas de anexos para detectar estado activo (Anexos 01 al 07)
  const rutasAnexos = [
    '/organigrama',
    '/gestion',
    '/acervo-fisico',
    '/acervo-digital',
    '/patrimonio',
    '/personal',
    '/nopatrimonial',
    '/acta',
  ]
  const estaEnAnexo = rutasAnexos.some((r) => location.pathname.startsWith(r))
  const [anexosAbierto, setAnexosAbierto] = useState(true)

  const infoEstructura = getInfoEstructura(false)
  const infoEstructuraSubmenu = getInfoEstructura(true)
  const roles = new Set(usuario?.roles.map(({ rol }) => rol) ?? [])
  const esAdmin = roles.has('administrador')
  const { data: estadoMantenimiento } = useQuery({
    queryKey: ['admin', 'mantenimiento'],
    queryFn: async () => {
      const res = await api.get<{ data: { activo: boolean; activado_en: string | null; activado_por: string | null } }>(
        '/admin/mantenimiento',
      )
      return res.data.data
    },
    enabled: esAdmin,
    staleTime: 15000,
  })
  const mantenimientoMut = useMutation({
    mutationFn: async (activo: boolean) => {
      const res = await api.post<{ data: { activo: boolean; activado_en: string | null; activado_por: string | null }; message: string }>(
        '/admin/mantenimiento',
        { activo },
      )
      return res.data
    },
    onSuccess: (res) => {
      queryClient.setQueryData(['admin', 'mantenimiento'], res.data)
      toast.success(res.message)
    },
  })
  const alternarMantenimiento = async () => {
    const proximo = !estadoMantenimiento?.activo
    const ok = await confirmar({
      title: proximo ? 'Activar modo mantenimiento' : 'Desactivar modo mantenimiento',
      description: proximo
        ? 'Todos los usuarios (responsables, servidores, ETTE y ETTS) verán la pantalla de mantenimiento y no podrán ingresar ni guardar datos. Solo los administradores seguirán teniendo acceso.'
        : 'El sistema volverá a estar disponible para todos los usuarios.',
      confirmText: proximo ? 'Activar mantenimiento' : 'Habilitar sistema',
      variant: proximo ? 'destructive' : 'default',
    })
    if (ok) mantenimientoMut.mutate(proximo)
  }
  const soloEtte = roles.has('ette') && !roles.has('etts') && !roles.has('administrador')
  const soloEtts = roles.has('etts') && !roles.has('ette') && !roles.has('administrador')
  const soloDelegado =
    roles.has('delegado_ette') && !roles.has('ette') && !roles.has('etts') && !roles.has('administrador')
  // «PDF y firma»: el titular ETTE firma el lado ETTE cuando suple al coordinador.
  const rutasEtte = new Set(['/', '/organigrama', '/anexos-entidad', '/pdf-firma', '/cadena-etts', '/reportes', '/observaciones', '/delegados'])
  const rutasEtts = new Set(['/', '/organigrama', '/anexos-entidad', '/entregas', '/cadena-etts', '/observaciones', '/reportes', '/cronograma', '/acta'])
  // El portal del delegado («/») ya es el explorador de sus dependencias; su
  // navegación se acota a él, «PDF y firma» (firma el lado ETTE desde su
  // cuenta) y observaciones.
  const rutasDelegado = new Set(['/', '/pdf-firma', '/observaciones'])
  const items = ITEMS_NAV.filter(
    (item) =>
      (!soloEtte || (item.ruta !== undefined && rutasEtte.has(item.ruta))) &&
      (!soloEtts || (item.ruta !== undefined && rutasEtts.has(item.ruta))) &&
      (!soloDelegado || (item.ruta !== undefined && rutasDelegado.has(item.ruta))) &&
      (permisos.has(item.permiso) ||
      item.permisosAlternativos?.some((permiso) => permisos.has(permiso))),
  )

  const nav = (
    <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2 text-xs">
      <div className="px-3 pt-2 pb-1.5 text-mini font-bold uppercase tracking-wider text-white/50">
        {roles.has('ette') ? 'Comité ETTE' : roles.has('etts') ? 'Equipo ETTS' : soloDelegado ? 'Coordinador ETTE' : usuario?.es_global ? 'Administración' : 'Servidor Público'}
      </div>
      {items.map((item) => {
        const Icono = item.ruta === '/organigrama' ? infoEstructura.icono : item.icono
        const etiquetaEfectiva =
          item.ruta === '/'
            ? soloDelegado
              ? 'Dependencias a mi cargo'
              : usuario?.es_global
                ? 'Dashboard'
                : 'Mi entrega'
            : item.ruta === '/organigrama'
            ? infoEstructura.etiqueta
            : item.etiqueta

        // Si es un módulo contenedor con submódulos hijos (ej. "Anexos de Transferencia")
        if (item.hijos && item.hijos.length > 0) {
          const hijosPermitidos = item.hijos.filter((h) =>
            permisos.has(h.permiso) || h.permisosAlternativos?.some((permiso) => permisos.has(permiso)),
          )
          if (hijosPermitidos.length === 0) return null

          return (
            <div key={item.etiqueta} className="space-y-1">
              <button
                type="button"
                onClick={() => setAnexosAbierto((prev) => !prev)}
                className={cn(
                  'w-full flex items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition-all duration-150',
                  estaEnAnexo
                    ? 'bg-white/20 text-white font-semibold'
                    : 'text-white/80 hover:bg-white/10 hover:text-white',
                )}
              >
                <div className="flex items-center gap-2.5 truncate">
                  <Icono className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.etiqueta}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="px-1.5 py-0.5 text-mini font-semibold bg-white/20 text-white rounded-full">
                    {hijosPermitidos.length}
                  </span>
                  {anexosAbierto ? (
                    <ChevronDown className="h-3.5 w-3.5 text-white/80" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 text-white/80" />
                  )}
                </div>
              </button>

              {anexosAbierto && (
                <div className="border-l border-white/20 ml-4 pl-2 space-y-1 pt-0.5 pb-1">
                  {hijosPermitidos.map((sub) => {
                    const SubIcono =
                      sub.ruta === '/organigrama' ? infoEstructuraSubmenu.icono : sub.icono
                    const subEtiqueta =
                      sub.ruta === '/organigrama' ? infoEstructuraSubmenu.etiqueta : sub.etiqueta
                    return (
                      <NavLink
                        key={sub.ruta}
                        to={sub.ruta}
                        onClick={() => setMenuAbierto(false)}
                        className={({ isActive }) =>
                          cn(
                            'flex items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition-all duration-150',
                            isActive
                              ? 'bg-white text-primary font-semibold shadow-sm'
                              : 'text-white/80 hover:bg-white/10 hover:text-white',
                          )
                        }
                      >
                        <SubIcono className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{subEtiqueta}</span>
                      </NavLink>
                    )
                  })}
                </div>
              )}
            </div>
          )
        }

        // Ítem regular directo
        return (
          <NavLink
            key={item.ruta}
            to={item.ruta!}
            end={item.ruta === '/'}
            onClick={() => setMenuAbierto(false)}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition-all duration-150',
                isActive
                  ? 'bg-white text-primary font-semibold shadow-sm'
                  : 'text-white/80 hover:bg-white/10 hover:text-white',
              )
            }
          >
            <Icono className="h-4 w-4 shrink-0" />
            <span className="truncate">{etiquetaEfectiva}</span>
          </NavLink>
        )
      })}
    </nav>
  )

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      {/* Barra lateral de navegación (Sidebar desktop) con color institucional (token --sidebar) */}
      <aside className="hidden w-64 shrink-0 flex-col bg-sidebar text-white shadow-sm md:flex">
        {/* Encabezado con Escudo Blanco Oficial */}
        <div className="flex h-16 items-center gap-2.5 border-b border-white/15 px-4">
          <img
            src="/brand/escudo-blanco.png"
            alt="Escudo de San Jerónimo"
            className="h-9 w-9 object-contain shrink-0"
          />
          <div className="min-w-0">
            <span className="block text-xs font-semibold leading-tight text-white truncate">
              Muni San Jerónimo
            </span>
            <span className="block text-mini text-white/75 leading-tight truncate">
              Sistema de Transferencia
            </span>
          </div>
        </div>

        {/* Lista de navegación */}
        {nav}

        {/* Pie institucional */}
        <div className="border-t border-white/15 p-3 text-nota text-white/70 flex items-center justify-between">
          <span>Gestión 2023 - 2026</span>
          <span className="font-medium text-white/85">Elaborado por OTI</span>
        </div>
      </aside>

      {/* Barra lateral móvil (Sidebar móvil overlay) */}
      {menuAbierto && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div
            className="absolute inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setMenuAbierto(false)}
          />
          <aside className="absolute left-0 top-0 flex h-full w-[min(18rem,88vw)] flex-col bg-sidebar text-white shadow-xl">
            <div className="flex h-16 items-center justify-between border-b border-white/15 px-4">
              <div className="flex items-center gap-2.5">
                <img
                  src="/brand/escudo-blanco.png"
                  alt="Escudo de San Jerónimo"
                  className="h-8 w-8 object-contain shrink-0"
                />
                <div>
                  <div className="text-xs font-semibold text-white leading-tight">
                    Muni San Jerónimo
                  </div>
                  <div className="text-mini text-white/75 leading-tight">
                    Sistema de Transferencia
                  </div>
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="text-white hover:bg-white/15 hover:text-white"
                onClick={() => setMenuAbierto(false)}
                aria-label="Cerrar menú"
              >
                <X className="h-5 w-5" />
              </Button>
            </div>
            {nav}
            <div className="border-t border-white/15 p-3 text-nota text-white/70 flex items-center justify-between">
              <span>Gestión 2023 - 2026</span>
              <span className="font-medium text-white/85">Elaborado por OTI</span>
            </div>
          </aside>
        </div>
      )}

      {/* Contenido principal y Topbar */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex min-h-16 items-center gap-2 border-b border-border bg-card px-2 py-2 shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:gap-3 sm:px-4">
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            onClick={() => setMenuAbierto(true)}
            aria-label="Abrir menú"
          >
            <Menu className="h-5 w-5" />
          </Button>

          <div className="min-w-0 flex-1">
            <DependenciaSelector />
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-xs font-semibold leading-tight text-foreground uppercase tracking-tight">
                {usuario?.nombre}
              </p>
              <p className="text-nota text-muted-foreground flex items-center justify-end gap-1.5 mt-0.5">
                <span className="font-mono">DNI {usuario?.dni}</span>
                <span>·</span>
                <span className="font-medium text-primary">
                  {getRolEtiqueta(usuario)}
                </span>
              </p>
            </div>
            {conDosPerfiles && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCambioPerfilAbierto(true)}
                className="text-xs gap-1.5 border-primary/40 text-primary"
                aria-label="Cambiar de perfil"
                title={`Perfil: ${perfilActual?.etiqueta ?? ''}. Clic para cambiar.`}
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                <span className="hidden md:inline">{usuario?.perfil_activo === 'ette' ? 'ETTE' : 'Entidad'}</span>
              </Button>
            )}
            {esAdmin && (
              <Button
                variant={estadoMantenimiento?.activo ? 'destructive' : 'outline'}
                size="sm"
                onClick={() => void alternarMantenimiento()}
                disabled={mantenimientoMut.isPending}
                className="text-xs gap-1.5 cursor-pointer"
                title={
                  estadoMantenimiento?.activo
                    ? 'Modo mantenimiento ACTIVO. Clic para rehabilitar el sistema.'
                    : 'Activar pantalla de mantenimiento para los usuarios'
                }
              >
                <Wrench className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">
                  {estadoMantenimiento?.activo ? 'Mantenimiento activo' : 'Mantenimiento'}
                </span>
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCambioPasswordAbierto(true)}
              className="text-xs gap-1.5"
              aria-label="Cambiar contraseña"
              title="Cambiar contraseña"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Contraseña</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void cerrarSesion()}
              className="text-xs gap-1.5 hover:bg-danger-soft hover:text-danger-fg hover:border-danger-border transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Salir</span>
            </Button>
          </div>
        </header>

        {esAdmin && estadoMantenimiento?.activo && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/40 bg-amber-500/15 px-4 py-2 text-xs text-amber-950 dark:text-amber-200">
            <div className="flex items-center gap-2 font-medium">
              <Wrench className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
              <span>
                <strong>Modo mantenimiento activo:</strong> los demás usuarios ven la pantalla de mantenimiento y no pueden ingresar ni registrar información.
              </span>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void alternarMantenimiento()}
              disabled={mantenimientoMut.isPending}
              className="h-7 border-amber-600/40 bg-background text-xs font-semibold cursor-pointer"
            >
              Desactivar mantenimiento
            </Button>
          </div>
        )}

        <main className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden p-3 sm:p-6">
          {navigation.state !== 'idle' && <p role="status" className="mb-3 text-xs text-muted-foreground">Cargando módulo…</p>}
          <Outlet />
        </main>
        <PerfilAccesoDialog
          open={cambioPerfilAbierto || perfilPorElegir}
          esEleccionInicial={!cambioPerfilAbierto && perfilPorElegir}
          onClose={() => setCambioPerfilAbierto(false)}
        />
        {/* La contraseña inicial se ofrece después de elegir el perfil, no a la vez. */}
        <CambiarPasswordDialog
          open={cambioPasswordAbierto || (ofrecerCambioInicial && !perfilPorElegir)}
          esPrimeraSesion={!cambioPasswordAbierto && ofrecerCambioInicial && !perfilPorElegir}
          onClose={() => {
            if (!cambioPasswordAbierto && usuario?.debe_cambiar_password) {
              posponerCambioPassword()
              setPospuesto(true)
            }
            setCambioPasswordAbierto(false)
          }}
        />
      </div>
    </div>
  )
}
