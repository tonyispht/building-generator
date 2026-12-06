import sys
from PIL import Image
out, files = sys.argv[1], sys.argv[2:]
ims = [Image.open(f) for f in files]
w, h = ims[0].size
w2, h2 = w // 2, h // 2
cols = 2
o = Image.new('RGB', (w2 * cols, h2 * ((len(ims) + 1) // cols)))
for i, im in enumerate(ims):
    o.paste(im.resize((w2, h2)), ((i % cols) * w2, (i // cols) * h2))
o.save(out)
