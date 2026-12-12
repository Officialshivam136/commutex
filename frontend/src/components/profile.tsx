import { useRef, useState, type FormEvent } from 'react';
import { useApi } from '../api/ApiContext';
import type { CommuteMode, Profile, ProfileUpdate } from '../api/types';
import { useSession } from '../auth/SessionContext';
import { collapse, nameError, normalizePhone, phoneError } from '../lib/rules';
import { errorMessage, fieldErrors } from '../lib/useAsync';
import { Icon } from './Icon';
import { Avatar, Banner, Button, ChoiceGroup, TextField } from './ui';
import { useToast } from './Toast';

const MODES: { value: CommuteMode; title: string; description: string }[] = [
  { value: 'DRIVER', title: 'Offer rides', description: 'I drive to the office and can take coworkers.' },
  { value: 'PASSENGER', title: 'Find rides', description: 'I want to travel with a coworker.' },
  { value: 'BOTH', title: 'Both', description: 'Sometimes I drive, sometimes I ride.' },
];

/** Name, role, how you commute, and optional phone and emergency contact. Used for first setup and for editing. */
export function ProfileForm({
  initial,
  submitLabel,
  onSaved,
}: {
  initial: Profile;
  submitLabel: string;
  onSaved(): void;
}) {
  const api = useApi();
  const { setUser } = useSession();
  const [name, setName] = useState(initial.fullName ?? '');
  const [designation, setDesignation] = useState(initial.designation ?? '');
  const [mode, setMode] = useState<CommuteMode | null>(initial.commuteMode);
  const [phone, setPhone] = useState(initial.phone ?? '');
  const [contactName, setContactName] = useState(initial.emergencyContact?.name ?? '');
  const [contactPhone, setContactPhone] = useState(initial.emergencyContact?.phone ?? '');
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [server, setServer] = useState<Record<string, string>>({});

  const contactHalf = !!collapse(contactName) !== !!normalizePhone(contactPhone);
  const errors = {
    name: nameError(name),
    mode: mode ? null : 'Choose how you want to use CommuteX.',
    phone: phoneError(phone),
    contactName:
      contactHalf && !collapse(contactName)
        ? 'Add their name, or clear the phone number.'
        : collapse(contactName) && nameError(contactName)
          ? 'Enter their name.'
          : null,
    contactPhone:
      contactHalf && !normalizePhone(contactPhone)
        ? 'Add a phone number, or clear the name.'
        : phoneError(contactPhone),
  };
  const show = (k: keyof typeof errors, serverKey: string) =>
    (submitted ? errors[k] : null) ?? server[serverKey] ?? null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    setError(null);
    setServer({});
    if (Object.values(errors).some(Boolean)) return;
    const hasContact = !!collapse(contactName) && !!normalizePhone(contactPhone);
    const update: ProfileUpdate = {
      fullName: name,
      designation: collapse(designation) || null,
      commuteMode: mode!,
      phone: normalizePhone(phone) || null,
      emergencyContact: hasContact ? { name: contactName, phone: contactPhone } : null,
    };
    setBusy(true);
    try {
      setUser(await api.updateProfile(update));
      onSaved();
    } catch (err) {
      const f = fieldErrors(err);
      setServer(f);
      if (!Object.keys(f).length) setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="stack-lg" onSubmit={submit} noValidate>
      {error ? <Banner tone="error">{error}</Banner> : null}
      <div className="stack">
        <TextField
          label="Full name"
          name="fullName"
          autoComplete="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={show('name', 'fullName')}
        />
        <TextField
          label="Role (optional)"
          name="designation"
          autoComplete="organization-title"
          placeholder="Senior Engineer"
          value={designation}
          onChange={(e) => setDesignation(e.target.value)}
          error={server.designation}
        />
      </div>
      <ChoiceGroup
        label="How will you use CommuteX?"
        value={mode}
        options={MODES}
        onChange={setMode}
        error={submitted ? errors.mode : null}
      />
      <TextField
        label="Your phone (optional)"
        name="phone"
        type="tel"
        autoComplete="tel"
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        help="Your company and coworkers cannot see it."
        error={show('phone', 'phone')}
      />
      <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="stack-sm" style={{ marginBottom: 12 }}>
          <strong>Emergency contact (optional)</strong>
          <span className="muted small" style={{ display: 'block' }}>
            Someone you can call quickly if something goes wrong on a ride. Only you can see it.
          </span>
        </legend>
        <TextField
          label="Contact name"
          name="contactName"
          value={contactName}
          onChange={(e) => setContactName(e.target.value)}
          error={show('contactName', 'emergencyContact.name')}
        />
        <TextField
          label="Contact phone"
          name="contactPhone"
          type="tel"
          value={contactPhone}
          onChange={(e) => setContactPhone(e.target.value)}
          error={show('contactPhone', 'emergencyContact.phone')}
        />
      </fieldset>
      <Button type="submit" size="lg" block loading={busy}>
        {submitLabel}
      </Button>
    </form>
  );
}

/** Crops the picked image to a centred square, scales it to 256px and re-encodes it as JPEG (which drops camera metadata, including GPS). */
export async function processPhoto(file: File): Promise<string> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('Use a JPEG, PNG or WebP image.');
  if (file.size > 8 * 1024 * 1024) throw new Error('That photo is larger than 8 MB. Choose a smaller one.');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("That file couldn't be read as an image."));
      i.src = url;
    });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    if (side < 64) throw new Error('That photo is too small. Use one at least 64 pixels wide.');
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error("Your browser couldn't process the photo.");
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, 256, 256);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function PhotoSection() {
  const api = useApi();
  const { user, setUser } = useSession();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!user) return null;
  const name = user.profile.fullName ?? user.email;
  const has = !!user.profile.photoUrl;

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const dataUrl = await processPhoto(file);
      setUser(await api.setPhoto(dataUrl));
      toast('Photo updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : errorMessage(err));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <div className="card stack">
      <div className="row" style={{ gap: 20, flexWrap: 'wrap' }}>
        <Avatar name={name} photoUrl={user.profile.photoUrl} size={88} />
        <div className="stack-sm grow">
          <strong>Profile photo</strong>
          <p className="muted small">
            It helps coworkers recognise you at pickup. It is cropped square, and camera details such as location are
            removed.
          </p>
          <div className="row-wrap">
            <input
              ref={input}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              hidden
              onChange={(e) => pick(e.target.files?.[0])}
              aria-label="Choose a photo"
            />
            <Button variant="secondary" size="sm" icon="camera" loading={busy} onClick={() => input.current?.click()}>
              {has ? 'Change photo' : 'Add photo'}
            </Button>
            {has ? (
              <Button
                variant="danger-ghost"
                size="sm"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    setUser(await api.setPhoto(null));
                  } catch (err) {
                    setError(errorMessage(err));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Remove
              </Button>
            ) : null}
          </div>
        </div>
      </div>
      {error ? <Banner tone="error">{error}</Banner> : null}
      {has ? (
        <label className="check">
          <input
            type="checkbox"
            checked={user.profile.showPhoto}
            onChange={async (e) => {
              const showPhoto = e.target.checked;
              try {
                setUser(await api.updateProfile({ showPhoto }));
              } catch (err) {
                setError(errorMessage(err));
              }
            }}
          />
          <span>
            <strong>Show my photo to coworkers</strong>
            <span className="muted small" style={{ display: 'block' }}>
              Only people at {user.company.name} can see it, and only while this is on.
            </span>
          </span>
        </label>
      ) : null}
    </div>
  );
}

export function VerificationChips({
  emailVerified,
  companyApproved,
  companyName,
}: {
  emailVerified: boolean;
  companyApproved: boolean;
  companyName: string;
}) {
  return (
    <div className="row-wrap">
      {emailVerified ? (
        <span className="chip chip-success">
          <Icon name="mail" size={14} /> Work email verified
        </span>
      ) : null}
      {companyApproved ? (
        <span className="chip chip-success">
          <Icon name="verified" size={14} /> Approved by {companyName}
        </span>
      ) : (
        <span className="chip chip-warning">Awaiting company approval</span>
      )}
    </div>
  );
}
