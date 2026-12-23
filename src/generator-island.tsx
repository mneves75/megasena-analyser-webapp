import { hydrateRoot } from 'react-dom/client';
import { GeneratorForm } from './components/generator-form';

export function hydrate(container: HTMLElement): void {
  hydrateRoot(container, <GeneratorForm />);
}
