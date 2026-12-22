<template>
  <BottomSheet
    :is-visible="isVisible"
    :title="$t('invitation.invite.title')"
    :subtitle="subtitle"
    icon="hi-solid-mail"
    icon-variant="blue"
    size="lg"
    role="dialog"
    autofocus
    @close="close"
  >
    <!-- Lo que el admin necesita saber antes de escribir, no después de fallar.
         En una liga de pago sus invitados entran sin suscripción, pero sólo
         hasta la mitad de los lugares: decirlo aquí evita gastar la invitación
         y llevarse el rechazo. -->
    <div
      v-if="guestSeats && guestSeats.available > 0"
      class="mb-4 flex items-start gap-2.5 rounded-xl bg-blue-50 dark:bg-blue-500/10 px-3.5 py-3"
    >
      <v-icon name="hi-solid-user-add" class="w-4 h-4 mt-0.5 shrink-0 text-blue-500" />
      <p class="text-2xs text-blue-800 dark:text-blue-300/90 leading-relaxed">
        {{ guestSeatsMessage }}
      </p>
    </div>

    <div
      v-else-if="guestSeats"
      class="mb-4 flex items-start gap-2.5 rounded-xl bg-amber-50 dark:bg-amber-900/20 px-3.5 py-3"
    >
      <v-icon name="hi-solid-lock-closed" class="w-4 h-4 mt-0.5 shrink-0 text-amber-500" />
      <p class="text-2xs text-amber-800 dark:text-amber-300/90 leading-relaxed">
        {{ guestSeatsMessage }}
      </p>
    </div>

    <!-- Quiniela o survivor de liga premium: no hay reparto que contar, pero
         sí conviene decir que la invitación abre contenido de pago. -->
    <div
      v-else-if="requiresPremium"
      class="mb-4 flex items-start gap-2.5 rounded-xl bg-blue-50 dark:bg-blue-500/10 px-3.5 py-3"
    >
      <v-icon name="hi-solid-user-add" class="w-4 h-4 mt-0.5 shrink-0 text-blue-500" />
      <p class="text-2xs text-blue-800 dark:text-blue-300/90 leading-relaxed">
        {{ $t('premium.invitation.guestAccess') }}
      </p>
    </div>

    <InvitationLinkPanel v-if="link" :link="link" @close="link = null" />

    <InviteFriendsSection
      v-if="isVisible"
      ref="friendsSection"
      :invitable-type="invitableType"
      :invitable-uuid="invitableUuid"
      :busy="isLinking"
      @share="shareWithFriend"
    />

    <form class="space-y-4" @submit.prevent="submit">
      <div>
        <label
          for="invite-email"
          class="block text-footnote font-semibold text-gray-700 dark:text-gray-300 mb-1.5"
        >
          {{ $t("invitation.invite.emailLabel") }}
        </label>
        <input
          id="invite-email"
          ref="emailInput"
          v-model="email"
          type="email"
          inputmode="email"
          autocomplete="email"
          :placeholder="$t('invitation.invite.emailPlaceholder')"
          :aria-invalid="!!emailError"
          :aria-describedby="emailError ? 'invite-email-error' : 'invite-email-hint'"
          class="w-full h-12 px-4 rounded-xl bg-gray-50 dark:bg-gray-800 border text-base text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500 transition-colors duration-150 focus:outline-none focus:ring-2"
          :class="
            emailError
              ? 'border-red-300 dark:border-red-500/50 focus:ring-red-500/50'
              : 'border-gray-200 dark:border-gray-700 focus:ring-blue-500/50'
          "
          :disabled="isSending"
        />

        <!-- El error va pegado al campo, no arriba del formulario -->
        <p
          v-if="emailError"
          id="invite-email-error"
          class="mt-1.5 text-footnote text-red-600 dark:text-red-400"
        >
          {{ emailError }}
        </p>
        <p
          v-else
          id="invite-email-hint"
          class="mt-1.5 text-footnote leading-relaxed text-gray-500 dark:text-gray-400"
        >
          {{ $t("invitation.invite.hint") }}
        </p>
      </div>

      <!-- Enviada: confirmación en el sitio, sin cerrar la hoja, para poder
           invitar a varias personas seguidas. -->
      <p
        v-if="lastSentTo"
        class="flex items-start gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 px-3 py-2.5 text-footnote text-emerald-700 dark:text-emerald-400"
      >
        <v-icon name="hi-solid-check-circle" class="w-4 h-4 mt-0.5 flex-shrink-0" aria-hidden="true" />
        <span>{{ $t("invitation.invite.sent", { email: lastSentTo }) }}</span>
      </p>
    </form>

    <!-- Pendientes -->
    <section class="mt-6">
      <h3 class="text-2xs font-bold uppercase tracking-wide text-gray-400 dark:text-gray-500">
        {{ $t("invitation.invite.pending.title") }}
      </h3>

      <p
        v-if="!isLoadingPending && !pending.length"
        class="mt-2 text-footnote text-gray-500 dark:text-gray-400"
      >
        {{ $t("invitation.invite.pending.empty") }}
      </p>

      <ul v-else class="mt-2 flex flex-col gap-1">
        <li
          v-for="invitation in pending"
          :key="invitation.uuid"
          class="flex items-center gap-3 px-3 py-2.5 rounded-xl bg-gray-50 dark:bg-gray-800/60"
        >
          <div class="flex-1 min-w-0">
            <p class="text-footnote font-medium text-gray-900 dark:text-white truncate">
              {{ invitation.invited_user?.fullname?.trim() || invitation.email }}
            </p>
            <p
              v-if="invitation.expires_at"
              class="text-2xs text-gray-500 dark:text-gray-400"
            >
              {{ $t("invitation.invite.pending.expires", { date: formatDate(invitation.expires_at) }) }}
            </p>
          </div>

          <button
            type="button"
            class="w-11 h-11 rounded-full flex items-center justify-center text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/10 active:scale-90 transition-all duration-150 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50"
            :aria-label="$t('invitation.link.shareWith', { name: invitation.invited_user?.fullname?.trim() || invitation.email })"
            :title="$t('invitation.link.share')"
            :disabled="isLinking"
            @click="shareInvitation(invitation.uuid)"
          >
            <v-icon name="hi-solid-share" class="w-4 h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            class="w-11 h-11 -mr-2 rounded-full flex items-center justify-center text-gray-400 dark:text-gray-500 hover:text-red-500 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 active:scale-90 transition-all duration-150 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500/50"
            :aria-label="$t('invitation.invite.pending.cancel')"
            :title="$t('invitation.invite.pending.cancel')"
            :disabled="cancellingUuid === invitation.uuid"
            @click="cancel(invitation.uuid)"
          >
            <v-icon name="md-cancel" class="w-4 h-4" />
          </button>
        </li>
      </ul>
    </section>

    <template #footer>
      <button
        type="button"
        class="w-full h-12 rounded-xl bg-blue-500 hover:bg-blue-600 active:scale-[0.98] text-white text-callout font-semibold transition-all duration-150 disabled:opacity-60 disabled:active:scale-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50"
        :disabled="isSending || !email.trim()"
        @click="submit"
      >
        {{ isSending ? $t("invitation.invite.sending") : $t("invitation.invite.send") }}
      </button>
    </template>
  </BottomSheet>
</template>

<script lang="ts" setup>
import { computed, nextTick, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import BottomSheet from "@/components/ui/BottomSheet.vue";
import InvitationLinkPanel from "@/components/invitation/InvitationLinkPanel.vue";
import InviteFriendsSection from "@/components/invitation/InviteFriendsSection.vue";
import InvitationService from "@/services/invitation/InvitationService";
import { useValidationStore } from "@/store";
import {
  InvitableType,
  Invitation,
  InvitationCandidate,
  InvitationGuestSeats,
  InvitationLink,
} from "@/interfaces/invitation/Invitation";

const props = defineProps<{
  isVisible: boolean;
  invitableType: InvitableType;
  invitableUuid: string;
  /** Lugares libres, para avisar antes de gastar una invitación. */
  spotsLeft?: number;
  /**
   * La liga de futbol de este contenido es de pago. Los invitados entran sin
   * suscripción —eso es lo que concede la invitación de un Premium—, así que
   * sirve para explicarlo, no para bloquear el formulario.
   */
  requiresPremium?: boolean;
}>();

const emit = defineEmits<{ close: []; sent: [invitation: Invitation] }>();

const { t, locale } = useI18n();
const validationStore = useValidationStore();

const email = ref("");
const isSending = ref(false);
const lastSentTo = ref("");
const pending = ref<Invitation[]>([]);
const guestSeats = ref<InvitationGuestSeats | null>(null);
const isLoadingPending = ref(false);
const cancellingUuid = ref("");
const link = ref<InvitationLink | null>(null);
const isLinking = ref(false);
const friendsSection = ref<InstanceType<typeof InviteFriendsSection> | null>(null);
const emailInput = ref<HTMLInputElement | null>(null);

const subtitle = computed(() => {
  if (typeof props.spotsLeft === "number" && props.spotsLeft <= 0) {
    return t("invitation.invite.noSpots");
  }
  if (typeof props.spotsLeft === "number") {
    return t(
      "invitation.invite.spotsLeft",
      { count: props.spotsLeft },
      props.spotsLeft,
    );
  }
  // Un mapa y no un ternario: con dos tipos "el que no es quiniela" era la liga
  // fantasy, pero al aparecer el survivor ese caso por defecto le habría puesto
  // el subtítulo equivocado.
  if (props.invitableType === "pool_group") return t("invitation.invite.subtitlePool");
  if (props.invitableType === "survivor_pool") return t("invitation.invite.subtitleSurvivor");
  return t("invitation.invite.subtitleLeague");
});

/**
 * Cuántos lugares de invitado quedan, en una frase. Sale de un computed y no
 * del template porque el plural necesita el tercer argumento de `t()`, que la
 * forma `$t` de la plantilla no acepta.
 */
const guestSeatsMessage = computed(() => {
  const seats = guestSeats.value;

  if (!seats) return "";

  if (seats.available <= 0) {
    return t("premium.invitation.guestSeatsFull", { limit: seats.limit });
  }

  return t(
    "premium.invitation.guestSeats",
    { count: seats.available, limit: seats.limit },
    seats.available,
  );
});

/**
 * El backend valida sobre `email` o sobre `invitable_uuid` según el motivo
 * (correo ya invitado vs. liga cerrada). Los dos se enseñan bajo el campo: es
 * el único sitio donde el usuario está mirando.
 */
const emailError = computed(
  () =>
    validationStore.getFieldError("email")[0] ||
    validationStore.getFieldError("invitable_uuid")[0] ||
    "",
);

watch(
  () => props.isVisible,
  async (visible) => {
    if (!visible) return;

    email.value = "";
    lastSentTo.value = "";
    link.value = null;
    guestSeats.value = null;
    validationStore.clearValidatorError();
    await loadPending();
    await nextTick();
    emailInput.value?.focus();
  },
);

/**
 * `silent` es para las recargas de después de invitar o cancelar: la lista ya
 * está en pantalla y ponerla en blanco un instante para volver a pintar lo
 * mismo se ve como un parpadeo.
 */
async function loadPending(silent = false): Promise<void> {
  if (!silent) isLoadingPending.value = true;

  try {
    const { invitations, guestSeats: seats } = await InvitationService.listPending(
      props.invitableType,
      props.invitableUuid,
    );
    pending.value = invitations;
    guestSeats.value = seats;
  } catch {
    if (!silent) {
      pending.value = [];
      guestSeats.value = null;
    }
  } finally {
    if (!silent) isLoadingPending.value = false;
  }
}

async function submit(): Promise<void> {
  const value = email.value.trim();
  if (!value || isSending.value) return;

  isSending.value = true;
  validationStore.clearValidatorError();

  try {
    const invitation = await InvitationService.invite({
      invitable_type: props.invitableType,
      invitable_uuid: props.invitableUuid,
      email: value,
    });

    lastSentTo.value = invitation.email;
    email.value = "";
    pending.value = [invitation, ...pending.value];
    emit("sent", invitation);

    // El reparto se relee en vez de restarle uno: si el invitado ya tenía
    // Premium no gastó plaza, y eso sólo lo sabe el servidor.
    void loadPending(true);
  } catch {
    // El interceptor ya dejó el detalle en el store de validación y mostró el
    // toast; aquí sólo hay que no cerrar la hoja.
  } finally {
    isSending.value = false;
  }
}

/**
 * Pide el enlace y lo enseña en su panel. Lo que lo impide (cupo lleno, sin boletos,
 * ya es miembro) lo dice el toast del interceptor; se limpia el store de validación
 * porque ese error no es del campo del correo.
 */
async function requestLink(request: () => Promise<InvitationLink>): Promise<boolean> {
  if (isLinking.value) return false;

  isLinking.value = true;
  try {
    link.value = await request();
    return true;
  } catch {
    validationStore.clearValidatorError();
    return false;
  } finally {
    isLinking.value = false;
  }
}

async function shareWithFriend(friend: InvitationCandidate): Promise<void> {
  const done = await requestLink(() =>
    InvitationService.linkForFriend(props.invitableType, props.invitableUuid, friend.uuid),
  );
  if (!done) return;

  // Pedir el enlace deja una invitación pendiente: la lista y su estado cambian.
  void loadPending(true);
  void friendsSection.value?.load();
}

async function shareInvitation(uuid: string): Promise<void> {
  await requestLink(() => InvitationService.linkForInvitation(uuid));
}

async function cancel(uuid: string): Promise<void> {
  cancellingUuid.value = uuid;
  try {
    await InvitationService.cancel(uuid);
    pending.value = pending.value.filter((item) => item.uuid !== uuid);
    if (link.value?.invitation_uuid === uuid) link.value = null;
    void friendsSection.value?.load();
    void loadPending(true);
  } finally {
    cancellingUuid.value = "";
  }
}

function formatDate(raw: string): string {
  const date = new Date(raw.replace(" ", "T"));
  if (Number.isNaN(date.getTime())) return raw;

  return date.toLocaleDateString(locale.value, {
    day: "numeric",
    month: "short",
  });
}

function close(): void {
  validationStore.clearValidatorError();
  emit("close");
}
</script>
