import { createContext } from 'react'

import type { Permiso } from '@/auth/permisos'
import type { LoginPayload, PerfilAccesoCodigo, Usuario } from '@/types/auth'

/** Estado de la sesión: mientras se resuelve `/auth/me`, autenticado o anónimo. */
export type EstadoSesion = 'cargando' | 'autenticado' | 'anonimo'

export interface AuthContextValue {
  estado: EstadoSesion
  usuario: Usuario | null
  /** Set de permisos efectivos (unión de los roles del usuario). */
  permisos: Set<Permiso>
  tiene: (permiso: Permiso) => boolean
  iniciarSesion: (payload: LoginPayload) => Promise<void>
  cerrarSesion: () => Promise<void>
  /** Reemplaza el perfil en memoria (p. ej. tras cambiar la contraseña). */
  actualizarUsuario: (perfil: Usuario) => void
  /** Cambia el lado (entidad / ETTE) con el que actúa la sesión y descarta los datos del otro lado. */
  cambiarPerfil: (perfil: PerfilAccesoCodigo) => Promise<void>
  /** Recién iniciada la sesión de quien tiene dos perfiles: se le pide elegir con cuál actuar. */
  perfilPorElegir: boolean
  /** Da por hecha la elección inicial del perfil. */
  confirmarPerfilElegido: () => void
}

export const AuthContext = createContext<AuthContextValue | null>(null)
