import { Injectable } from '@nestjs/common';

@Injectable()
export class BillingService {
  status() {
    const configured = !!process.env.STRIPE_SECRET_KEY;
    return { configured, provider: configured ? 'stripe' : null };
  }
}