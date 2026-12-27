import { useEffect, useRef, useState } from "react";
import { Marker, useMap } from "react-map-gl/maplibre";
import { cn } from "@/lib/utils";
import { ringMidpoints } from "@/lib/ringMidpoints";

// A point handle has a 28px hit area, a midpoint handle 24px: below this on-screen length
// of a segment, its midpoint handle would cover the point handles at both ends
const MIN_SEGMENT_PX = 56;

/**
 * Midpoint handles for every segment of a closed outline that is long enough on screen.
 * Short segments get none, so grabbing a point doesn't grab the midpoint instead; zooming
 * in brings them back. Must be rendered inside the <Map>.
 */
export function MidpointMarkers({
  vertices,
  className,
  onInsert,
}: {
  vertices: number[][];
  className?: string;
  onInsert: (afterIndex: number, lngLat: [number, number]) => void;
}) {
  const { current: mapRef } = useMap();
  // on-screen lengths change with the zoom: re-render after zooming
  const [, setZoomVersion] = useState(0);
  useEffect(() => {
    const map = mapRef?.getMap();
    if (!map) return;
    const rerender = () => setZoomVersion((version) => version + 1);
    map.on("zoomend", rerender);
    return () => {
      map.off("zoomend", rerender);
    };
  }, [mapRef]);

  const map = mapRef?.getMap();
  return ringMidpoints(vertices, true)
    .filter(({ afterIndex }) => {
      if (!map) return true;
      const start = vertices[afterIndex];
      const end = vertices[(afterIndex + 1) % vertices.length];
      const startPoint = map.project({ lng: start[0], lat: start[1] });
      const endPoint = map.project({ lng: end[0], lat: end[1] });
      return (
        Math.hypot(startPoint.x - endPoint.x, startPoint.y - endPoint.y) >=
        MIN_SEGMENT_PX
      );
    })
    .map(({ afterIndex, lngLat }) => (
      <MidpointMarker
        key={afterIndex}
        lngLat={lngLat}
        className={className}
        onInsert={(insertedLngLat) => onInsert(afterIndex, insertedLngLat)}
      />
    ));
}

/**
 * A small handle between two points of an outline. Clicking it inserts a point at
 * the handle, dragging it inserts the point where it's dropped.
 */
function MidpointMarker({
  lngLat,
  onInsert,
  className,
}: {
  lngLat: [number, number];
  onInsert: (lngLat: [number, number]) => void;
  // border colour of the handle, matching the outline it belongs to
  className?: string;
}) {
  // a drag ends with a click on the same handle, that click must not insert again
  const draggedRef = useRef(false);
  return (
    <Marker
      longitude={lngLat[0]}
      latitude={lngLat[1]}
      anchor="center"
      draggable
      onDragEnd={(event) => {
        draggedRef.current = true;
        onInsert([event.lngLat.lng, event.lngLat.lat]);
        // the click (if any) follows right after the drag; reset afterwards, so a drag
        // released elsewhere doesn't swallow the next real click
        setTimeout(() => {
          draggedRef.current = false;
        }, 0);
      }}
      onClick={(event) => {
        // the handle sits inside the map container: without this the map's click handler
        // would also add a point at the end of the outline
        event.originalEvent.stopPropagation();
        if (draggedRef.current) return;
        onInsert(lngLat);
      }}
    >
      {/* larger transparent hit area around the visible handle, easier to hit on a tablet */}
      <div className="flex size-6 cursor-copy items-center justify-center">
        <div
          className={cn(
            "size-2.5 rounded-full border-2 bg-white/70 shadow",
            className,
          )}
        />
      </div>
    </Marker>
  );
}
