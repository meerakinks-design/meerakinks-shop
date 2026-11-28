import { testimonialCreateSchema } from '@/lib/validation/testimonial.schema';
import { requireAdminApi } from '@/server/auth/guards';
import { assertSameOrigin, jsonOk, readJson, withApi } from '@/server/http';
import { createTestimonial } from '@/server/services/testimonials.service';

export const dynamic = 'force-dynamic';

export const POST = withApi(async (request) => {
  assertSameOrigin(request);
  await requireAdminApi();
  const input = testimonialCreateSchema.parse(await readJson(request));
  return jsonOk(await createTestimonial(input), 201);
});
