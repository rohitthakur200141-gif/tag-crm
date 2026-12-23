'use client';

// The caller's guess of how likely a lead is to become a customer, 0 to 100%. null = not judged yet.
const tone = v => (v >= 70 ? 'high' : v >= 40 ? 'mid' : 'low');
const word = v => (v >= 70 ? 'High' : v >= 40 ? 'Medium' : 'Low');

export function ChancePill({ value }) {
  if (value === null || value === undefined) return null;
  return <span className={'chance-pill ' + tone(value)} title={`${value}% chance of converting`}>{value}%</span>;
}

export function ChanceSlider({ value, onChange, disabled }) {
  const set = value !== null && value !== undefined;
  // Tapping the handle where it already rests changes nothing, so a tap counts as choosing that value too.
  const pick = e => onChange(Number(e.target.value));
  return (
    <div className={'chance-box ' + (set ? tone(value) : 'unset')}>
      <div className="chance-top">
        <span>Chance of converting</span>
        {set ? <><b>{value}%</b><small>{word(value)}</small><button type="button" className="link-btn" disabled={disabled} onClick={() => onChange(null)}>Clear</button></>
          : <small>Slide to set</small>}
      </div>
      <input type="range" min="0" max="100" step="5" value={set ? value : 50} disabled={disabled} onChange={pick} onClick={pick}
        style={{ '--at': (set ? value : 0) + '%' }} aria-label="Chance of converting" aria-valuetext={set ? `${value}%` : 'Not set'} />
      <div className="chance-ends" aria-hidden="true"><span>0%</span><span>50%</span><span>100%</span></div>
    </div>
  );
}
