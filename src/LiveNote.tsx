// Shown when a step needs a live model call and the call fails (for example, the demo's API credit ran out).
// It never invents results: it says the live call failed, shows the recorded numbers from our real 30 Nov run,
// and links to the demo video where the step runs live.
const VIDEO = 'https://youtu.be/VzcxifNAw34';

const RECORDED: Record<string, string> = {
  port: 'On our sample (a gpt-4o export ported to gpt-4.1-mini), every rule was matched after tuning.',
  persona: 'The EARS spec on this screen comes from the in-browser fingerprint and does not need the AI rule finder, which only adds extra rules.',
  proof: 'On our sample, the blind AI judge picked the original 1 time in 10, no better than chance, and the style match was 99.1.',
  hosts: 'On our sample, GPT-4o mini was the best value host: 99.7 fidelity at 94% lower cost than the original.',
};

export function LiveNote({ step }: { step: keyof typeof RECORDED }) {
  return (
    <div className="warn" role="status">
      <p>
        <b>The live model call did not go through.</b> This hosted demo's API credit may have run out. Everything before this step runs in your
        browser and still works.
      </p>
      <p>
        Recorded result from our real run on 30 Nov 2026: {RECORDED[step]} Watch this step run live in the{' '}
        <a href={VIDEO} target="_blank" rel="noreferrer">demo video</a>, or run the app locally with your own key (see the README).
      </p>
    </div>
  );
}
