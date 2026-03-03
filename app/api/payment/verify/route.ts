import { NextResponse } from "next/server";
import crypto from "crypto";
import prisma from "@/lib/db";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    // ===============================
    // 1️⃣ Check Session
    // ===============================
    const session = await getServerSession(authOptions);

    if (!session?.user?.id || !session.user.organizationId) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
    } = await req.json();

    if (
      !razorpay_order_id ||
      !razorpay_payment_id ||
      !razorpay_signature
    ) {
      return NextResponse.json(
        { error: "Missing payment details" },
        { status: 400 }
      );
    }

    // ===============================
    // 2️⃣ Verify Razorpay Signature
    // ===============================
    const sign = razorpay_order_id + "|" + razorpay_payment_id;

    const expectedSignature = crypto
      .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET!)
      .update(sign)
      .digest("hex");

    if (expectedSignature !== razorpay_signature) {
      return NextResponse.json(
        { error: "Invalid signature" },
        { status: 400 }
      );
    }

    // ===============================
    // 3️⃣ Prevent Duplicate Payment
    // ===============================
    const existingPayment = await prisma.payment.findFirst({
      where: { transactionId: razorpay_payment_id },
    });

    if (existingPayment) {
      return NextResponse.json({ success: true });
    }

    // ===============================
    // 4️⃣ Increment User Quota
    // ===============================
    const updatedUser = await prisma.user.update({
      where: { id: session.user.id },
      data: {
        imageQuota: {
          increment: 5, // 🔥 Each payment adds 5 slots
        },
      },
    });

    // ===============================
    // 5️⃣ Save Payment Record
    // ===============================
    await prisma.payment.create({
      data: {
        userId: session.user.id,
        organizationId: session.user.organizationId,
        amount: 500, // adjust if dynamic
        slotsPurchased: 5,
        transactionId: razorpay_payment_id,
        status: "SUCCESS",
      },
    });

    // ===============================
    // 6️⃣ Response
    // ===============================
    return NextResponse.json({
      success: true,
      addedQuota: 5,
      remainingUserQuota: updatedUser.imageQuota,
    });

  } catch (error) {
    console.error("PAYMENT VERIFY ERROR:", error);

    return NextResponse.json(
      { error: "Payment verification failed" },
      { status: 500 }
    );
  }
}