import { testimonialOrderSchema } from '@/lib/validation/testimonial.schema';
import { requireAdminApi } from '@/server/auth/guards';
import { assertSameOrigin, jsonOk, readJson, withApi } from '@/server/http';
import { reorderTestimonials } from '@/server/services/testimonials.service';

export const dynamic = 'force-dynamic';

export const PUT = withApi(async (request) => {
  assertSameOrigin(request);
  await requireAdminApi();
  const input = testimonialOrderSchema.parse(await readJson(request));
  await reorderTestimonials(input.ids);
  return jsonOk({});
});
