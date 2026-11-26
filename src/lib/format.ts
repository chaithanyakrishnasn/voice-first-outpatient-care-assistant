const clinicDate = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric",
});
const clinicDateTime = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short",
});

export const formatDate = (value: Date) => clinicDate.format(value);
export const formatDateTime = (value: Date) => clinicDateTime.format(value);
