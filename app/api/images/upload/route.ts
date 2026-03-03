import { NextResponse } from "next/server";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { s3 } from "@/lib/s3";
import prisma from "@/lib/db";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { firestore } from "@/lib/firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";

export const runtime = "nodejs";

type UploadedData = {
  url: string;
  key: string;
};

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);

    if (!session?.user?.id || !session.user.organizationId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const isAdmin = session.user.role === "ADMIN";

    const formData = await req.formData();
    const files = formData.getAll("files") as File[];

    if (!files.length) {
      return NextResponse.json({ error: "No files" }, { status: 400 });
    }

    // Parse tags
    let tagIds: string[] = [];
    const rawTags = formData.get("tags");
    if (rawTags) {
      tagIds = JSON.parse(rawTags.toString());
    }

    // =====================================================
    // 🔥 QUOTA CHECK
    // =====================================================
    if (!isAdmin) {
      const user = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: { imageQuota: true },
      });

      if (!user || user.imageQuota < files.length) {
        return NextResponse.json(
          { error: "Not enough upload quota" },
          { status: 403 }
        );
      }
    }

    // =====================================================
    // 🔥 STEP 1: Upload to S3 FIRST (outside transaction)
    // =====================================================
    const uploadedData: UploadedData[] = [];

    for (const file of files) {
      const buffer = Buffer.from(await file.arrayBuffer());
      const key = `users/${session.user.id}/${Date.now()}-${file.name}`;

      await s3.send(
        new PutObjectCommand({
          Bucket: process.env.AWS_BUCKET_NAME!,
          Key: key,
          Body: buffer,
          ContentType: file.type,
        })
      );

      const imageUrl = `https://${process.env.AWS_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/${key}`;

      uploadedData.push({ url: imageUrl, key });
    }

    // =====================================================
    // 🔥 STEP 2: SHORT TRANSACTION (DB only)
    // =====================================================
    const createdImages = await prisma.$transaction(async (tx) => {
      if (!isAdmin) {
        await tx.user.update({
          where: { id: session.user.id },
          data: { imageQuota: { decrement: files.length } },
        });
      }

      const images = [];

      for (const fileData of uploadedData) {
        const image = await tx.image.create({
          data: {
            url: fileData.url,
            uploadedById: session.user.id,
            organizationId: session.user.organizationId!, // ✅ assert non-null
            tags: tagIds,
          },
        });
        images.push(image);
      }

      return images;
    });

    // =====================================================
    // 🔥 STEP 3: Firestore Notifications (TAG users only)
    // =====================================================
    for (const image of createdImages) {
      for (const receiverId of tagIds) {
        await firestore.collection("notifications").add({
          senderId: session.user.id,
          receiverId,
          message: `${session.user.name} tagged you in an image`,
          imageUrl: image.url,
          imageId: image.id,
          organizationId: session.user.organizationId!, // ✅ assert non-null
          isRead: false,
          createdAt: FieldValue.serverTimestamp(),
        });
      }
    }

    return NextResponse.json({ success: true, uploadedImages: createdImages });
  } catch (error) {
    console.error("UPLOAD ERROR:", error);
    return NextResponse.json({ error: "Upload failed" }, { status: 500 });
  }
}