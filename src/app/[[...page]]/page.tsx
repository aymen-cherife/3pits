import Spa from '@/ui/Spa';
/** Une seule page : tout le reste est une application monopage côté navigateur. */
export const dynamic = 'force-static';
export function generateStaticParams() { return [{ page: [] }]; }
export default function Page() { return <Spa />; }
