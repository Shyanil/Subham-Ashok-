import { projectConfig } from '@/src/config/project';

export function StartingPrices() {
  return (
    <ul className="starting-prices" aria-label="Apartment areas and prices">
      {Object.entries(projectConfig.CONFIGURATION_DETAILS).map(([configuration, details]) => (
        <li key={configuration}>
          <span className="starting-prices-label">{configuration}</span>
          <strong>{configuration === '2 BHK' && <span className="block font-sans text-xs">Starting at</span>}{details.price}</strong>
          {details.area && <span className="mt-1 block text-sm font-semibold text-current">{details.area}</span>}
        </li>
      ))}
    </ul>
  );
}
