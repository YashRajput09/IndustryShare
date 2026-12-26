import cloudinary from "../config/cloudinary.js";

export interface UploadedImage {
  public_id: string;
  url: string;
}

// Upload single image

export const uploadImage = (
  buffer: Buffer,
  folder: string
): Promise<UploadedImage> => {
  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: `industryshare/${folder}`,

        resource_type: "image",

        allowed_formats: ["jpg", "jpeg", "png", "webp"],

        transformation: [
          {
            width: 1200,
            height: 1200,
            crop: "limit",
          },
        ],
      },

      (error, result) => {
        if (error || !result) {
          reject(error ?? new Error("Image upload failed"));
          return;
        }

        resolve({
          public_id: result.public_id,
          url: result.secure_url,
        });
      }
    );

    uploadStream.on("error", reject);

    uploadStream.end(buffer);
  });
};

// Delete single image

export const deleteImage = async (
  publicId: string
): Promise<void> => {
  await cloudinary.uploader.destroy(publicId);
};

// Delete multiple images

export const deleteMultipleImages = async (
  images: UploadedImage[]
) => {
  return Promise.allSettled(
    images.map((image) => deleteImage(image.public_id))
  );
};

// Upload multiple images

export const uploadMultipleImages = async (
  files: Express.Multer.File[],
  folder: string
): Promise<UploadedImage[]> => {
  const results = await Promise.allSettled(
    files.map((file) => uploadImage(file.buffer, folder))
  );

  const uploadedImages: UploadedImage[] = [];

  for (const result of results) {
    if (result.status === "fulfilled") {
      uploadedImages.push(result.value);
    }
  }

  if (uploadedImages.length !== files.length) {
    await deleteMultipleImages(uploadedImages);

    throw new Error("One or more image uploads failed");
  }

  return uploadedImages;
};