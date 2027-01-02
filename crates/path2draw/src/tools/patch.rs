//! The patches that the tools make.

use crate::scene::table::Shape;
use crate::scene::value::{Key, Object, Value, key};

pub fn text(text: &str) -> Value {
    Value::Text(text.into())
}

fn object<const N: usize>(properties: [(Key, Value); N]) -> Value {
    Value::Object(Object::new(properties.into()))
}

pub fn delete(shape: &Shape) -> Value {
    let id = shape.value.get(&key::ID).clone();
    object([(key::OP, text("delete")), (key::ID, id)])
}

pub fn update(shape: &Shape, props: Object) -> Value {
    object([
        (key::OP, text("update")),
        (key::ID, shape.value.get(&key::ID).clone()),
        (key::PROPS, Value::Object(props)),
    ])
}

pub fn put(shape: Object) -> Value {
    object([(key::OP, text("put")), (key::SHAPE, Value::Object(shape))])
}
