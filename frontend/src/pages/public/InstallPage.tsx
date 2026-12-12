import { useState } from 'react';
import { Button } from '../../components/ui';
import { useInstall } from '../../lib/install';

const STEPS: [string, string[]][] = [
  [
    'Android (Chrome)',
    ['Open this page in Chrome.', 'Tap the ⋮ menu.', 'Choose "Install app" or "Add to Home screen".'],
  ],
  ['iPhone and iPad (Safari)', ['Open this page in Safari.', 'Tap the Share button.', 'Choose "Add to Home Screen".']],
  [
    'Computer (Chrome or Edge)',
    ['Open this page.', 'Click the install icon at the right of the address bar.', 'Confirm with "Install".'],
  ],
];

export default function InstallPage() {
  const { canPrompt, installed, install } = useInstall();
  const [copied, setCopied] = useState(false);
  const link = `${window.location.origin}/install`;

  return (
    <section className="section">
      <div className="container stack" style={{ maxWidth: 720 }}>
        <div className="stack-sm">
          <h1>Install CommuteX</h1>
          <p className="muted">
            Add CommuteX to your phone or computer. It gets its own icon and opens full screen, with no app store
            needed.
          </p>
        </div>

        <div className="card stack-sm">
          {installed ? (
            <strong>CommuteX is installed on this device.</strong>
          ) : canPrompt ? (
            <Button size="lg" icon="arrowRight" onClick={() => void install()}>
              Install app
            </Button>
          ) : (
            <p>
              <strong>Follow the steps for your device below.</strong> This browser does not offer a one-tap install
              right now.
            </p>
          )}
        </div>

        <div className="card stack-sm">
          <strong>Open it on your phone</strong>
          <p className="muted small">Send yourself this link, open it on the phone and install from there.</p>
          <p>
            <a href={link}>{link}</a>
          </p>
          <div>
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                await navigator.clipboard?.writeText(link);
                setCopied(true);
              }}
            >
              {copied ? 'Link copied' : 'Copy link'}
            </Button>
          </div>
        </div>

        {STEPS.map(([device, steps]) => (
          <div key={device} className="card stack-sm">
            <h3>{device}</h3>
            <ol>
              {steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </section>
  );
}
