import { createServerFn } from "@tanstack/react-start";
import { appointmentSchema, slotsSchema, slugSchema } from "./public-booking";

export const getPublicPage = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => slugSchema.parse(input))
  .handler(async ({ data }) => {
    const { readPublicPage } = await import("./public-booking.server");
    return readPublicPage(data);
  });
export const getPublicSlots = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => slotsSchema.parse(input))
  .handler(async ({ data }) => {
    const { readPublicSlots } = await import("./public-booking.server");
    return readPublicSlots(data);
  });
export const createPublicAppointment = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => appointmentSchema.parse(input))
  .handler(async ({ data }) => {
    const { bookPublicAppointment } = await import("./public-booking.server");
    return bookPublicAppointment(data);
  });
