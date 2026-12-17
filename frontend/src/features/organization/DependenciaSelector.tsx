import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Building2, UserCheck } from 'lucide-react'

import { useAuth, useDependenciaActiva } from '@/auth/hooks'
import { Badge } from '@/components/ui/badge'
import { Combobox, type ComboboxOption } from '@/components/ui/combobox'
import { cn } from '@/lib/utils'

import { listarDependencias } from './dependencias.service'

/**
 * Selector o indicador de dependencia activa según la jerarquía del usuario (plan §5, E2).
 * - Superjefes (Admin / ETTS): Monitoreo global y selector de todas las dependencias.
 * - Jefes de Dependencia / Servidores: Chip fijo con su despacho oficial asignado,
 *   sin posibilidad de alternar a dependencias no autorizadas.
 */
export function DependenciaSelector({ className }: { className?: string }) {
  const { usuario } = useAuth()
  const { dependenciaId, setDependenciaId } = useDependenciaActiva()
  const esGlobal = usuario?.es_global === true

  const { data, isLoading, isError } = useQuery({
    queryKey: ['dependencias', 'catalogo'],
    queryFn: () => listarDependencias(),
    staleTime: 5 * 60_000,
    enabled: esGlobal || (usuario?.dependencias_ambito?.length ?? 0) > 0,
  })

  const opcionesDependencias = useMemo<ComboboxOption<number>[]>(
    () =>
      (data ?? []).map((d) => ({
        value: d.id,
        label: `[${d.codigo}] · ${d.nombre}`,
      })),
    [data],
  )

  const opcionesGlobales = useMemo<ComboboxOption<number>[]>(
    () => [
      { value: 0, label: '🏛️ Monitoreo Global (Todo el Municipio)' },
      ...opcionesDependencias,
    ],
    [opcionesDependencias],
  )

  if (isError) {
    return (
      <span className="text-xs text-muted-foreground">
        No se pudo cargar el catálogo de dependencias.
      </span>
    )
  }

  const esJefe =
    Boolean(usuario?.servidor?.es_responsable) ||
    Boolean(
      usuario?.roles?.some((r) => r.rol === 'responsable_centro_costo'),
    )
  const esCoordinadorEtte = Boolean(
    usuario?.roles?.some((r) => r.rol === 'delegado_ette'),
  ) && !esJefe

  // Dependencia actualmente activa encontrada en los datos o en el perfil
  const dependenciaActual =
    data?.find((d) => d.id === dependenciaId) ??
    (usuario?.servidor?.dependencia ? {
      id: usuario.servidor.dependencia.id,
      codigo: usuario.servidor.dependencia.codigo,
      nombre: usuario.servidor.dependencia.nombre,
      nivel: usuario.servidor.dependencia.nivel,
    } : null)

  // Caso 1: Usuario con ámbito restringido a una única dependencia (Jefe de OTI o Servidor)
  if (!esGlobal && (!data || data.length <= 1)) {
    return (
      <div
        className={cn(
          'inline-flex items-center gap-2 rounded-lg border border-primary/30 bg-primary/10 px-3 py-1.5 text-xs text-foreground shadow-sm max-w-md',
          className,
        )}
        title={dependenciaActual?.nombre ?? 'Despacho asignado'}
      >
        <Building2 className="h-4 w-4 shrink-0 text-primary" />
        <div className="flex items-center gap-1.5 truncate">
          {dependenciaActual ? (
            <>
              <span className="font-mono text-nota font-bold text-primary shrink-0">
                [{dependenciaActual.codigo}]
              </span>
              <span className="truncate font-semibold uppercase tracking-tight text-foreground">
                {dependenciaActual.nombre}
              </span>
            </>
          ) : (
            <span className="text-muted-foreground italic">Cargando despacho...</span>
          )}
        </div>
        {esJefe ? (
          <Badge
            variant="outline"
            className="ml-auto shrink-0 border-secondary/40 bg-secondary/15 text-secondary text-mini font-bold px-1.5 py-0 uppercase"
          >
            <UserCheck className="mr-1 h-3 w-3" />
            Jefatura
          </Badge>
        ) : esCoordinadorEtte ? (
          <Badge
            variant="outline"
            className="ml-auto shrink-0 border-primary/40 bg-primary/15 text-primary text-mini font-bold px-1.5 py-0 uppercase"
          >
            Coordinador ETTE
          </Badge>
        ) : (
          <Badge
            variant="outline"
            className="ml-auto shrink-0 border-border bg-muted text-muted-foreground text-mini font-medium px-1.5 py-0 uppercase"
          >
            Servidor
          </Badge>
        )}
      </div>
    )
  }

  // Caso 2: Usuario responsable de múltiples unidades subordinadas (subárbol)
  if (!esGlobal && data && data.length > 1) {
    return (
      <div className={cn('relative flex items-center', className)}>
        <Combobox<number>
          aria-label="Dependencia subordinada activa"
          disabled={isLoading}
          loading={isLoading}
          clearable={false}
          options={opcionesDependencias}
          value={dependenciaId ?? data[0]?.id ?? null}
          onChange={(val) => {
            if (val !== null) setDependenciaId(val)
          }}
          placeholder="Buscar dependencia subordinada…"
          searchPlaceholder="Escriba código o nombre del centro de costo…"
          vacioTexto="No se encontró ningún centro de costo"
          className="w-full max-w-md"
          popoverClassName="sm:min-w-[28rem] max-w-[min(36rem,calc(100vw-2rem))]"
        />
      </div>
    )
  }

  // Caso 3: Superjefe / Administrador / ETTS / ETTE (Ámbito institucional completo)
  return (
    <div className={cn('relative flex items-center', className)}>
      <Combobox<number>
        aria-label="Dependencia institucional activa"
        disabled={isLoading}
        loading={isLoading}
        clearable={dependenciaId !== null}
        options={opcionesGlobales}
        value={dependenciaId ?? 0}
        onChange={(val) => setDependenciaId(!val || val === 0 ? null : val)}
        placeholder="🏛️ Monitoreo Global (Todo el Municipio)"
        searchPlaceholder="Escriba código o nombre del centro de costo…"
        vacioTexto="No se encontró ningún centro de costo"
        className="w-full max-w-md"
        popoverClassName="sm:min-w-[28rem] max-w-[min(36rem,calc(100vw-2rem))]"
      />
    </div>
  )
}
