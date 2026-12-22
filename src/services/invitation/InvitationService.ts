import { AxiosError, type AxiosRequestConfig } from "axios";
import { useApiFantasy } from "@/composables/useApiFantasy";
import { ApiResponse } from "@/interfaces/api/ApiResponse";
import {
  InvitableType,
  Invitation,
  InvitationCandidates,
  InvitationCreatePayload,
  InvitationGuestSeats,
  InvitationLink,
  PendingInvitations,
} from "@/interfaces/invitation/Invitation";

export class InvitationService {
  private readonly api;

  constructor() {
    const { apiFantasyInstance } = useApiFantasy();
    this.api = apiFantasyInstance;
  }

  async invite(payload: InvitationCreatePayload): Promise<Invitation> {
    const response = await this.api.post<ApiResponse<Invitation>>(
      "invitations",
      payload,
    );

    if (response.data.code === 201) {
      return response.data.data;
    }
    throw new AxiosError("Failed to send invitation");
  }

  /**
   * Las pendientes y, si toca, el reparto de plazas para invitados sin Premium.
   *
   * `guest_seats` viaja al nivel del sobre y no dentro de `data` porque no
   * describe a ninguna invitación concreta sino a la liga entera. Se pide junto
   * con la lista porque se pintan en la misma hoja: separarlo sería una segunda
   * llamada para dibujar lo mismo.
   */
  async listPending(
    invitableType: InvitableType,
    invitableUuid: string,
  ): Promise<PendingInvitations> {
    const response = await this.api.get<
      ApiResponse<Invitation[]> & { guest_seats?: InvitationGuestSeats | null }
    >(`invitations/${invitableType}/${invitableUuid}`);

    if (response.data.code === 200) {
      return {
        invitations: response.data.data,
        guestSeats: response.data.guest_seats ?? null,
      };
    }
    throw new AxiosError("Failed to fetch invitations");
  }

  /**
   * Vista previa del enlace del correo. No requiere sesión, y va silenciosa
   * porque la pantalla dibuja su propio estado de error (un enlace vencido no
   * es un fallo que reportar con un toast).
   */
  async showByToken(token: string): Promise<Invitation> {
    const response = await this.api.post<ApiResponse<Invitation>>(
      "invitations/token",
      { token },
      { _silent: true } as AxiosRequestConfig & { _silent?: boolean },
    );

    if (response.data.code === 200) {
      return response.data.data;
    }
    throw new AxiosError("Failed to fetch invitation");
  }

  async accept(token: string): Promise<Invitation> {
    const response = await this.api.post<ApiResponse<Invitation>>(
      "invitations/accept",
      { token },
    );

    if (response.data.code === 200) {
      return response.data.data;
    }
    throw new AxiosError("Failed to accept invitation");
  }

  async decline(token: string): Promise<void> {
    const response = await this.api.post<ApiResponse<null>>(
      "invitations/decline",
      { token },
    );

    if (response.data.code !== 200) {
      throw new AxiosError("Failed to decline invitation");
    }
  }

  /** Los amigos del admin para la hoja de invitar. Silenciosa: sin ella queda invitar por correo. */
  async candidates(
    invitableType: InvitableType,
    invitableUuid: string,
    search: string,
  ): Promise<InvitationCandidates> {
    const response = await this.api.get<ApiResponse<InvitationCandidates>>(
      `invitations/${invitableType}/${invitableUuid}/candidates`,
      {
        params: search ? { search } : {},
        _silent: true,
      } as AxiosRequestConfig & { _silent?: boolean },
    );

    if (response.data.code === 200) {
      return response.data.data;
    }
    throw new AxiosError("Failed to fetch friends to invite");
  }

  /** El enlace personal de un amigo: 201 si creó su invitación, 200 si ya tenía una viva. */
  async linkForFriend(
    invitableType: InvitableType,
    invitableUuid: string,
    friendUuid: string,
  ): Promise<InvitationLink> {
    const response = await this.api.post<ApiResponse<InvitationLink>>(
      "invitations/link",
      {
        invitable_type: invitableType,
        invitable_uuid: invitableUuid,
        friend_uuid: friendUuid,
      },
    );

    if (response.data.code === 200 || response.data.code === 201) {
      return response.data.data;
    }
    throw new AxiosError("Failed to create invitation link");
  }

  /** El enlace de una invitación pendiente, sea a un amigo o a un correo. */
  async linkForInvitation(invitationUuid: string): Promise<InvitationLink> {
    const response = await this.api.get<ApiResponse<InvitationLink>>(
      `invitations/${invitationUuid}/link`,
    );

    if (response.data.code === 200) {
      return response.data.data;
    }
    throw new AxiosError("Failed to fetch invitation link");
  }

  async cancel(invitationUuid: string): Promise<void> {
    const response = await this.api.delete<ApiResponse<null>>(
      `invitations/${invitationUuid}`,
    );

    if (response.data.code !== 200) {
      throw new AxiosError("Failed to cancel invitation");
    }
  }
}

export default new InvitationService();
