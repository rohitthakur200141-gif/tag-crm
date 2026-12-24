'use client';
import Icon from '../components/icons';

// Shown in a form when the person is already busy at the chosen time. clash: the error from api() ({ message, data: { clash } }).
export default function ClashNotice({ error, onUse, onAnyway, anywayLabel }) {
  const clash = error?.data?.clash;
  if (!clash) return null;
  const free = new Date(clash.nextFree);
  const sameDay = free.toDateString() === new Date(clash.at).toDateString();
  const label = free.toLocaleString(undefined, { ...(sameDay ? {} : { day: 'numeric', month: 'short' }), hour: 'numeric', minute: '2-digit' });
  return (
    <div className="notice warn clash" role="alert">
      <Icon name="alert" />
      <div className="grow">
        <div>{error.message}</div>
        <div className="row-gap">
          <button type="button" className="btn btn-primary btn-sm" onClick={() => onUse(clash.nextFree)}>Use {label}</button>
          {onAnyway && <button type="button" className="btn btn-sm" onClick={onAnyway}>{anywayLabel}</button>}
        </div>
      </div>
    </div>
  );
}
