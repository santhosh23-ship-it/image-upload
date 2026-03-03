import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

export async function GET() {
  try {
    const session = await getServerSession(authOptions);

    if (!session?.user?.id || !session.user.organizationId) {
      return NextResponse.json([], { status: 401 });
    }

    const isAdmin = session.user.role === "ADMIN";

    let images = [];

    if (isAdmin) {
      // ✅ Admin sees all images in org
      images = await prisma.image.findMany({
        where: {
          organizationId: session.user.organizationId,
        },
        orderBy: { createdAt: "desc" },
        include: {
          uploadedBy: { select: { id: true, name: true } },
        },
      });
    } else {
      // ✅ Normal user logic
      images = await prisma.image.findMany({
        where: {
          organizationId: session.user.organizationId,
          OR: [
            // Uploaded by user
            { uploadedById: session.user.id },

            // Tagged images
            { tags: { has: session.user.id } },

            // Images without tags
            { tags: { equals: [] } },
          ],
        },
        orderBy: { createdAt: "desc" },
        include: {
          uploadedBy: { select: { id: true, name: true } },
        },
      });
    }

    // ✅ Make sure tags is always an array
    const safeImages = images.map((img) => ({
      ...img,
      tags: img.tags ?? [],
    }));

    // ✅ Collect unique tag IDs
    const allTagIds = [
      ...new Set(safeImages.flatMap((img) => img.tags)),
    ];

    let tagUsers: { id: string; name: string | null }[] = [];

    if (allTagIds.length > 0) {
      tagUsers = await prisma.user.findMany({
        where: { id: { in: allTagIds } },
        select: { id: true, name: true },
      });
    }

    // ✅ Attach taggedUsers
    const formattedImages = safeImages.map((img) => ({
      ...img,
      taggedUsers: tagUsers.filter((user) =>
        img.tags.includes(user.id)
      ),
    }));

    return NextResponse.json(formattedImages);

  } catch (error) {
    console.error("GET IMAGES ERROR:", error);
    return NextResponse.json([], { status: 500 });
  }
}