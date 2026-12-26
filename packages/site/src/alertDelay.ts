/** How long a live region (the load notice's alert, the error page's, a toast's status) is in the page, empty, before
 *  it gets its text, in milliseconds. A screen reader must know the region before its text changes. The time is React
 *  Aria's: "found most times less than 100ms were not consistent when announcing with Safari" (LiveAnnouncer.tsx in
 *  github.com/adobe/react-spectrum). It has a module of its own, so that a page with a toast does not import the load
 *  notice's scripts for it. */
export const ALERT_DELAY = 100;
