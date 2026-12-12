/** Producción completa de un episodio: audio (ElevenLabs) -> timeline -> render (Remotion) -> master (FFmpeg). */
import { generateAudio } from './audio';
import { renderEpisode } from './render';
import { writeTimeline } from './timeline';

const ep = process.argv[2];
await generateAudio(ep);
writeTimeline(ep);
await renderEpisode(ep);
