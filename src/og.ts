/** The picture that messages and social networks show for a contest. */
import type { drawPage } from './archive';

type ContestPage = NonNullable<ReturnType<typeof drawPage>>;

export function contestCard(atlas: Uint8Array, { draw }: ContestPage): Uint8Array<ArrayBuffer> {
  throw new Error(`Not drawn yet: ${draw.contestNumber}, ${atlas.length}`);
}
