import Link from "next/link";
import { sized } from "@/lib/image";

const HOURS = ["17:00", "18:00", "19:00", "20:00", "21:00"];
const PITCH = "https://images.pexels.com/photos/41364295/pexels-photo-41364295.jpeg";

/** The last field: a lit pitch from above, and the one question that starts a booking. */
export function Closing() {
  return (
    <section aria-labelledby="penutup" className="relative flex min-h-svh items-center overflow-hidden bg-ink text-white">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={sized(PITCH, 2000)} alt="Lapangan bola dengan lampu menyala, dilihat dari atas" loading="lazy" className="absolute inset-0 size-full object-cover" />
      <div className="absolute inset-0 bg-ink/55" aria-hidden />
      <div className="gutter relative w-full py-20">
        <h2 id="penutup" className="display rise text-[11.4vw] md:text-[10vw]">
          Nanti malam
          <br />
          kosong jam berapa?
        </h2>
        <ul className="mt-10 flex flex-wrap gap-2 md:mt-14 md:gap-3">
          {HOURS.map((h) => (
            <li key={h} className="rise">
              <Link
                href={`/?jam=${h}#tempat`}
                className="display flex h-20 items-center bg-ball px-5 text-5xl text-ink transition-[transform,background-color] duration-150 hover:bg-white active:scale-[0.97] md:h-28 md:px-8 md:text-7xl"
              >
                {h}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
